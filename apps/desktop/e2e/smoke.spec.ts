import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
    _electron as electron,
    expect,
    test,
    type ElectronApplication,
    type Page,
} from '@playwright/test';

/** Launches the real app (dist/main + renderer/). Needs: npm run web:copy && npm run build. */
const desktop = path.resolve(__dirname, '..');
let app: ElectronApplication;
let page: Page;
// Fresh profile per run: never the installed app's data, never its single-instance lock.
const userData = mkdtempSync(path.join(tmpdir(), 'fateboard-e2e-'));

test.beforeAll(async () => {
    app = await electron.launch({
        args: [desktop],
        cwd: desktop,
        env: { ...process.env, FATEBOARD_USER_DATA_DIR: userData },
    });
    page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
});

test.afterAll(async () => {
    await app?.close();
    rmSync(userData, { recursive: true, force: true });
});

test('opens the editor from the bundled app:// origin', async () => {
    expect(page.url()).toBe('app://fateboard/draw');
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
    expect(await page.title()).toMatch(/fateboard/i);
});

test('the page has no Node.js access', async () => {
    const globals = await page.evaluate(() => ({
        require: typeof (window as unknown as { require?: unknown }).require,
        process: typeof (window as unknown as { process?: unknown }).process,
        module: typeof (window as unknown as { module?: unknown }).module,
    }));
    expect(globals).toEqual({ require: 'undefined', process: 'undefined', module: 'undefined' });
});

test('every renderer process runs in the OS sandbox', async () => {
    // app.getAppMetrics() reports `sandboxed` on macOS and Windows; Linux relies on the unit-tested prefs.
    const renderers = await app.evaluate(({ app: electronApp }) =>
        electronApp
            .getAppMetrics()
            .filter((m) => m.type === 'Tab')
            .map((m) => m.sandboxed),
    );
    expect(renderers.length).toBeGreaterThan(0);
    if (process.platform !== 'linux')
        for (const sandboxed of renderers) expect(sandboxed).toBe(true);
});

test('responses carry the desktop CSP', async () => {
    const csp = await page.evaluate(async () =>
        (await fetch('/draw')).headers.get('content-security-policy'),
    );
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toMatch(/googletagmanager|unsafe-eval/);
});

test('cannot read files outside the bundled build', async () => {
    const statuses = await page.evaluate(async () => {
        const urls = [
            '/%2e%2e/%2e%2e/package.json',
            '/..%2f..%2fpackage.json',
            '/assets/missing-file.js',
        ];
        return Promise.all(urls.map(async (u) => (await fetch(u)).status));
    });
    for (const status of statuses) expect(status).not.toBe(200);
});

// No E2E check for `use-mock-keychain` (BUG-309): Playwright's Electron loader appends it to every app it launches,
// on every OS, so a test here cannot see what the app does. The rule (macOS, unpacked only) is in
// `policy.test.ts`; that `main.ts` applies it before start-up is in `config.test.ts`.

test('uses the isolated test profile', async () => {
    const dir = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'));
    expect(dir).toBe(userData);
});

test('cannot navigate away or open windows', async () => {
    const opened = await page.evaluate(() => window.open('http://example.com/') === null);
    expect(opened).toBe(true);
    await page.evaluate(() => {
        window.location.href = 'http://example.com/';
    });
    await expect.poll(() => page.url(), { timeout: 2_000 }).toBe('app://fateboard/draw');
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
});
