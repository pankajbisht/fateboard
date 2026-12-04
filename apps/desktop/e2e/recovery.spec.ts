import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';

/** A crashed editor page is reloaded by the main process (src/main/recovery.ts). */
const desktop = path.resolve(__dirname, '..');
const userData = mkdtempSync(path.join(tmpdir(), 'fateboard-e2e-recovery-'));
let app: ElectronApplication;
/** Main-process output, printed when the test fails or closing hangs (BUG-310: Linux CI). */
const output: string[] = [];

const within = <T>(work: Promise<T>, ms: number): Promise<T | 'timeout'> =>
    Promise.race([work, new Promise<'timeout'>((done) => setTimeout(() => done('timeout'), ms))]);

/** Every process under `pid` (`ps`, not on Windows): pid, parent, state (`D` dumping core, `Z` zombie), age, command. */
function processTree(pid: number | undefined): { pid: number; row: string }[] {
    if (!pid || process.platform === 'win32') return [];
    let rows: string[];
    try {
        // -A = every process on Linux and macOS (macOS `-e` adds each environment instead)
        rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,stat=,etime=,args='], {
            encoding: 'utf8',
            maxBuffer: 32 * 1024 * 1024,
        })
            .split('\n')
            .map((row) => row.trim())
            .filter(Boolean);
    } catch (error) {
        console.error(`[recovery] ps failed: ${String(error).slice(0, 300)}`);
        return [];
    }
    const tree: { pid: number; row: string }[] = [];
    const parents = new Set([pid]);
    for (let grew = true; grew;) {
        grew = false;
        for (const row of rows) {
            const [child, parent] = row.split(/\s+/).map(Number);
            if (parents.has(parent!) && !parents.has(child!)) {
                parents.add(child!);
                tree.push({ pid: child!, row: row.slice(0, 220) });
                grew = true;
            }
        }
    }
    return tree;
}

function diagnose(reason: string): void {
    const pid = app?.process().pid;
    let corePattern = 'n/a';
    try {
        corePattern = readFileSync('/proc/sys/kernel/core_pattern', 'utf8').trim();
    } catch {
        /* not Linux */
    }
    console.error(
        [
            `[recovery] ${reason} (BUG-310)`,
            `core_pattern: ${corePattern}`,
            `processes under ${pid}:\n${processTree(pid)
                .map((p) => p.row)
                .join('\n')}`,
            `main-process output (last 60 lines):\n${output.join('').split('\n').slice(-60).join('\n')}`,
        ].join('\n'),
    );
}

/** Ends the app and every process it started (a killed main process can leave its zygotes behind). */
function killAll(): void {
    const pid = app?.process().pid;
    for (const p of processTree(pid).reverse()) {
        if (!Number.isInteger(p.pid) || p.pid <= 1 || p.pid === process.pid) continue; // never a group / self
        try {
            process.kill(p.pid, 'SIGKILL');
        } catch {
            /* already gone */
        }
    }
    app?.process().kill('SIGKILL');
}

const removeProfile = () =>
    rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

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

test.afterEach(() => {
    const info = test.info();
    if (info.status !== info.expectedStatus) diagnose(`test ${info.status}`);
});

test.afterAll(async () => {
    if (!app) return;
    const closing = app.close();
    closing.catch(() => {}); // settled below or by the kill
    if ((await within(closing, 10_000)) === 'timeout') {
        diagnose('app.close() still running after 10 s');
        killAll();
        removeProfile();
        throw new Error('app.close() did not finish within 10 s (diagnostics above, BUG-310)');
    }
    removeProfile();
});

test('reloads the editor after the page crashes', async () => {
    const before = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]!.webContents.getOSProcessId(),
    );
    await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer();
    });
    // a NEW page process on the editor: right after the call the old page still looks loaded (BUG-310)
    await expect
        .poll(
            () =>
                app.evaluate(({ BrowserWindow }, old) => {
                    const contents = BrowserWindow.getAllWindows()[0]?.webContents;
                    if (!contents || contents.isCrashed() || contents.isLoading()) return null;
                    return contents.getOSProcessId() !== old
                        ? contents.getURL()
                        : 'same page process';
                }, before),
            { timeout: 30_000 },
        )
        .toBe('app://fateboard/draw');
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
});
