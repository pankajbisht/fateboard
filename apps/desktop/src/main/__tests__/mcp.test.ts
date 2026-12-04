import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMcpServer } from '../mcp';

const token = '12'.repeat(24);
const port = 43000 + Math.floor(Math.random() * 1000);
const url = `http://127.0.0.1:${port}/mcp`;
const calls: [string, unknown][] = [];
let stop: () => Promise<void>;

beforeAll(async () => {
    stop = await startMcpServer({ enabled: true, port, token }, (tool, args) => {
        calls.push([tool, args]);
        if (tool === 'get_board_image') return Promise.resolve('iVBORw0KGgo=');
        if (tool === 'list_pages') return Promise.reject(new Error('no board'));
        return Promise.resolve({ ok: tool });
    });
});
afterAll(() => stop());

describe('local MCP server', () => {
    it('refuses requests without the key, from web pages, and other paths / methods', async () => {
        expect((await fetch(url, { method: 'POST' })).status).toBe(403);
        const auth = { Authorization: `Bearer ${token}` };
        expect(
            (
                await fetch(url, {
                    method: 'POST',
                    headers: { ...auth, Origin: 'https://x.example' },
                })
            ).status,
        ).toBe(403);
        expect(
            (await fetch(`http://127.0.0.1:${port}/other`, { method: 'POST', headers: auth }))
                .status,
        ).toBe(404);
        expect((await fetch(url, { method: 'GET', headers: auth })).status).toBe(405);
    });

    it('lists the tools and relays calls to the page', async () => {
        const client = new Client({ name: 'test', version: '1.0.0' });
        await client.connect(
            new StreamableHTTPClientTransport(new URL(url), {
                requestInit: { headers: { Authorization: `Bearer ${token}` } },
            }),
        );
        expect((await client.listTools()).tools).toHaveLength(4);
        const text = await client.callTool({ name: 'get_board', arguments: {} });
        expect(text.content).toEqual([{ type: 'text', text: '{"ok":"get_board"}' }]);
        const image = await client.callTool({ name: 'get_board_image', arguments: {} });
        expect(image.content).toEqual([
            { type: 'image', data: 'iVBORw0KGgo=', mimeType: 'image/png' },
        ]);
        const failed = await client.callTool({ name: 'list_pages', arguments: {} });
        expect(failed.isError).toBe(true);
        const unknown = await client.callTool({ name: 'rm_rf', arguments: {} });
        expect(unknown.isError).toBe(true);
        expect(calls.map(([t]) => t)).toEqual(['get_board', 'get_board_image', 'list_pages']);
        await client.close();
    });

    it('a taken port rejects', async () => {
        await expect(
            startMcpServer({ enabled: true, port, token }, () => Promise.resolve(null)),
        ).rejects.toThrow();
    });
});
