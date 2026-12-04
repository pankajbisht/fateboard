import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

/** Local MCP server (PLATFORMS.md §10.2, 2026-12-01): Claude draws a diagram into the open board. */
const desktop = path.resolve(__dirname, '..');
const userData = mkdtempSync(path.join(tmpdir(), 'fateboard-e2e-'));
const PORT = 43191;
const TOKEN = 'ab'.repeat(24);
const URL_ = `http://127.0.0.1:${PORT}/mcp`;
let app: ElectronApplication;

test.beforeAll(async () => {
    writeFileSync(
        path.join(userData, 'mcp.json'),
        JSON.stringify({ enabled: true, port: PORT, token: TOKEN }),
    );
    app = await electron.launch({
        args: [desktop],
        cwd: desktop,
        env: { ...process.env, FATEBOARD_USER_DATA_DIR: userData },
    });
    const page = await app.firstWindow();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
});

test.afterAll(async () => {
    // the board changed: say it was saved, or the unsaved-changes prompt holds the close (D2)
    await (
        await app?.firstWindow()
    )
        ?.evaluate(() =>
            (
                window as unknown as { fateboard: { setDirty: (d: boolean) => void } }
            ).fateboard.setDirty(false),
        )
        .catch(() => undefined);
    await app?.close();
    rmSync(userData, { recursive: true, force: true });
});

test('a wrong key and a web page are refused', async () => {
    const wrong = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer nope' } });
    expect(wrong.status).toBe(403);
    const web = await fetch(URL_, {
        method: 'POST',
        headers: { Authorization: `Bearer ${TOKEN}`, Origin: 'https://example.com' },
    });
    expect(web.status).toBe(403);
});

test('Claude lists the tools, draws a diagram and reads it back', async () => {
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(
        new StreamableHTTPClientTransport(new URL(URL_), {
            requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
        }),
    );
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
        'add_diagram',
        'get_board',
        'get_board_image',
        'list_pages',
    ]);

    const added = await client.callTool({
        name: 'add_diagram',
        arguments: {
            nodes: [
                { id: 'a', text: 'Start' },
                { id: 'b', text: 'Check', shape: 'diamond' },
                { id: 'c', text: 'Done', shape: 'pill' },
            ],
            edges: [
                { from: 'a', to: 'b' },
                { from: 'b', to: 'c' },
            ],
        },
    });
    const result = JSON.parse((added.content as { text: string }[])[0]!.text) as {
        nodes: number;
        edges: number;
    };
    expect(result).toMatchObject({ nodes: 3, edges: 2 });

    const board = await client.callTool({ name: 'get_board', arguments: {} });
    const summary = JSON.parse((board.content as { text: string }[])[0]!.text) as {
        objects: { text?: string }[];
    };
    expect(summary.objects.map((o) => o.text).filter(Boolean)).toEqual(
        expect.arrayContaining(['Start', 'Check', 'Done']),
    );
    await client.close();
});
