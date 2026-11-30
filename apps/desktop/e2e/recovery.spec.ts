import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

/** A crashed editor page is reloaded by the main process (src/main/recovery.ts). */
const desktop = path.resolve(__dirname, '..');
const userData = mkdtempSync(path.join(tmpdir(), 'fateboard-e2e-recovery-'));
let app: ElectronApplication;

test.beforeAll(async () => {
    app = await electron.launch({
        args: [desktop],
        cwd: desktop,
        env: { ...process.env, FATEBOARD_USER_DATA_DIR: userData },
    });
    const page = await app.firstWindow();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
});

test.afterAll(async () => {
    await app?.close();
    rmSync(userData, { recursive: true, force: true });
});

test('reloads the editor after the page crashes', async () => {
    await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer();
    });
    await expect
        .poll(
            () =>
                app.evaluate(({ BrowserWindow }) => {
                    const contents = BrowserWindow.getAllWindows()[0]?.webContents;
                    return contents && !contents.isCrashed() && !contents.isLoading()
                        ? contents.getURL()
                        : null;
                }),
            { timeout: 30_000 },
        )
        .toBe('app://fateboard/draw');
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
});
