import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    _electron as electron,
    expect,
    test,
    type ElectronApplication,
    type Page,
} from '@playwright/test';

/** The DesktopBridge (DESKTOP.md D2 / D3, 2026-12-01): files through the shell, nothing else exposed. */
const desktop = path.resolve(__dirname, '..');
let app: ElectronApplication;
let page: Page;
const userData = mkdtempSync(path.join(tmpdir(), 'fateboard-e2e-'));
const files = mkdtempSync(path.join(tmpdir(), 'fateboard-files-'));

test.beforeAll(async () => {
    app = await electron.launch({
        args: [desktop],
        cwd: desktop,
        env: { ...process.env, FATEBOARD_USER_DATA_DIR: userData },
    });
    page = await app.firstWindow();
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
    rmSync(files, { recursive: true, force: true });
});

test('the page gets the bridge, never ipcRenderer', async () => {
    const seen = await page.evaluate(() => {
        const b = (window as unknown as { fateboard?: Record<string, unknown> }).fateboard;
        return { version: b?.version, ipc: typeof (b as { ipcRenderer?: unknown })?.ipcRenderer };
    });
    expect(seen).toEqual({ version: 1, ipc: 'undefined' });
});

test('the local AI refuses a bad request with a typed error, before any call', async () => {
    const answer = await page.evaluate(() =>
        (
            window as unknown as { fateboard: { askLocalAi: (r: unknown) => Promise<unknown> } }
        ).fateboard.askLocalAi({ system: 's', prompt: '', schema: {} }),
    );
    expect(answer).toMatchObject({ ok: false, error: { code: 'bad-request' } });
});

test('Save writes the board where the Save dialog says', async () => {
    const target = path.join(files, 'mine');
    await app.evaluate(({ dialog }, p) => {
        dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: p });
    }, target);
    const saved = await page.evaluate(async () => {
        const b = (
            window as unknown as { fateboard: { saveFile: (r: unknown) => Promise<unknown> } }
        ).fateboard;
        return b.saveFile({
            bytes: new TextEncoder().encode('{"pages":[]}').buffer,
            suggestedName: 'x',
            path: null,
        });
    });
    expect(saved).toEqual({ name: 'mine.fateboard', path: `${target}.fateboard` });
    expect(readFileSync(`${target}.fateboard`, 'utf8')).toBe('{"pages":[]}');
});

test('a path the user never picked is not written', async () => {
    const elsewhere = path.join(files, 'not-picked.fateboard');
    await app.evaluate(({ dialog }) => {
        dialog.showSaveDialog = (() => Promise.resolve({ canceled: true })) as never;
    });
    const saved = await page.evaluate(async (p) => {
        const b = (
            window as unknown as { fateboard: { saveFile: (r: unknown) => Promise<unknown> } }
        ).fateboard;
        return b.saveFile({ bytes: new ArrayBuffer(4), suggestedName: 'x', path: p });
    }, elsewhere);
    expect(saved).toBeNull();
    expect(existsSync(elsewhere)).toBe(false);
});

test('a board opened from the OS arrives in the editor', async () => {
    test.skip(
        process.platform !== 'darwin',
        'open-file is the macOS way; Windows / Linux pass argv',
    );
    const board = path.join(files, 'from-os.fateboard');
    writeFileSync(board, readFileSync(path.join(files, 'mine.fateboard')));
    const opened = page.evaluate(
        () =>
            new Promise<string>((resolve) =>
                (
                    window as unknown as {
                        fateboard: { onOpenFile: (h: (f: { name: string }) => void) => void };
                    }
                ).fateboard.onOpenFile((f) => resolve(f.name)),
            ),
    );
    await app.evaluate(
        ({ app: a }, p) => a.emit('open-file', { preventDefault: () => {} }, p),
        board,
    );
    expect(await opened).toBe('from-os.fateboard');
});
