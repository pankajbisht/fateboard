import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

/** A crashed editor page is reloaded by the main process (src/main/recovery.ts). */
const desktop = path.resolve(__dirname, '..');
const userData = mkdtempSync(path.join(tmpdir(), 'fateboard-e2e-recovery-'));
let app: ElectronApplication;
/** Main-process output, printed only when closing hangs (BUG-310: Linux CI, after the crash). */
const output: string[] = [];

const within = <T>(work: Promise<T>, ms: number): Promise<T | 'timeout'> =>
    Promise.race([work, new Promise<'timeout'>((done) => setTimeout(() => done('timeout'), ms))]);

/** Electron's child processes (a crashed renderer left as a zombie shows `Z`); not on Windows. */
function childProcesses(pid: number | undefined): string {
    if (!pid || process.platform === 'win32') return 'n/a';
    try {
        const rows = execFileSync('ps', ['-e', '-o', 'pid=,ppid=,stat=,etime=,args='], {
            encoding: 'utf8',
        });
        return rows
            .split('\n')
            .filter((row) => row.trim().split(/\s+/)[1] === String(pid))
            .map((row) => row.trim().slice(0, 200))
            .join('\n');
    } catch (error) {
        return `ps failed: ${String(error)}`;
    }
}

test.beforeAll(async () => {
    app = await electron.launch({
        args: [desktop],
        cwd: desktop,
        env: { ...process.env, FATEBOARD_USER_DATA_DIR: userData },
    });
    for (const stream of [app.process().stdout, app.process().stderr]) {
        stream?.on('data', (chunk: Buffer) => output.push(String(chunk)));
    }
    const page = await app.firstWindow();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
});

test.afterAll(async () => {
    if (!app) return;
    const closing = app.close();
    closing.catch(() => {}); // settled below or by the kill
    if ((await within(closing, 10_000)) === 'timeout') {
        const pid = app.process().pid;
        // a main process blocked (e.g. by a modal dialog) does not answer this
        const windows = await within(
            app.evaluate(({ BrowserWindow }) =>
                BrowserWindow.getAllWindows().map((w) => ({
                    destroyed: w.isDestroyed(),
                    visible: w.isVisible(),
                    crashed: w.webContents.isCrashed(),
                    url: w.webContents.getURL(),
                })),
            ),
            3_000,
        ).catch((error: unknown) => `evaluate failed: ${String(error)}`);
        console.error(
            [
                '[recovery] app.close() still running after 10 s (BUG-310)',
                `main process answers: ${windows === 'timeout' ? 'NO (blocked)' : JSON.stringify(windows)}`,
                `child processes of ${pid}:\n${childProcesses(pid)}`,
                `main-process output (last 60 lines):\n${output.join('').split('\n').slice(-60).join('\n')}`,
            ].join('\n'),
        );
        app.process().kill('SIGKILL');
        rmSync(userData, { recursive: true, force: true });
        throw new Error(
            'app.close() did not finish within 10 s after the crash test (diagnostics above, BUG-310)',
        );
    }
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
