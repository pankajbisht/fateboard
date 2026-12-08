import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const desktop = path.resolve(__dirname, '../../..');
const read = (p: string) => readFileSync(path.join(desktop, p), 'utf8');

describe('packaging config', () => {
    const yml = read('electron-builder.yml');
    const fuse = (name: string) =>
        new RegExp(`^\\s+${name}:\\s*(true|false)\\s*$`, 'm').exec(yml)?.[1];

    it('locks the Electron binary with fuses', () => {
        expect(fuse('runAsNode')).toBe('false');
        expect(fuse('enableNodeOptionsEnvironmentVariable')).toBe('false');
        expect(fuse('enableNodeCliInspectArguments')).toBe('false');
        expect(fuse('grantFileProtocolExtraPrivileges')).toBe('false');
        expect(fuse('enableCookieEncryption')).toBe('true');
        expect(fuse('enableEmbeddedAsarIntegrityValidation')).toBe('true');
        expect(fuse('onlyLoadAppFromAsar')).toBe('true');
        expect(yml).toMatch(/^asar: true$/m);
    });

    it('asks macOS for the fewest hardened runtime exceptions', () => {
        expect(yml).toContain('entitlements: build/entitlements.mac.plist');
        expect(yml).toContain('entitlementsInherit: build/entitlements.mac.plist');
        const keys = [...read('build/entitlements.mac.plist').matchAll(/<key>(.*?)<\/key>/g)];
        expect(keys.map((k) => k[1])).toEqual([
            'com.apple.security.cs.allow-jit',
            'com.apple.security.device.audio-input',
        ]);
    });

    it('ships no source maps and no web source', () => {
        expect(yml).toContain("'!dist/**/*.map'");
        expect(yml).not.toMatch(/src\//);
    });
});

describe('main process wiring', () => {
    const main = read('src/main/main.ts');

    it('uses the shared secure webPreferences and starts on the app origin', () => {
        // the shared secure values plus ONLY the sandboxed preload (D2, DECISIONS 2026-12-01)
        expect(main).toMatch(
            /webPreferences: \{\s*\.\.\.SECURE_WEB_PREFERENCES,\s*preload: path\.join\(app\.getAppPath\(\), 'dist', 'preload', 'preload\.js'\),\s*\}/,
        );
        expect(main).toContain('loadURL(APP_START_URL)');
        expect(main).toContain('app.enableSandbox()');
        expect(main).toContain('requestSingleInstanceLock()');
        expect(main).toMatch(/app\.isPackaged && hasDebugSwitch\(/);
        // user data is set before the single-instance lock (the lock lives in that folder)
        expect(main.indexOf("app.setPath('userData'")).toBeGreaterThan(-1);
        expect(main.indexOf("app.setPath('userData'")).toBeLessThan(
            main.indexOf('requestSingleInstanceLock()'),
        );
        expect(main).not.toMatch(/loadFile|file:\/\/|http:\/\/localhost/);
    });

    it('recovers from page crashes and logs main-process errors', () => {
        expect(main).toContain("'render-process-gone'");
        expect(main).toContain('planReload(');
        expect(main).toContain("process.on('uncaughtException'");
        expect(main).toContain("process.on('unhandledRejection'");
    });

    it('applies the dev-only switches (macOS mock keychain) from policy, before the single-instance lock', () => {
        // the E2E cannot check this: Playwright adds `use-mock-keychain` to every Electron app it launches (BUG-309)
        const applied = main.indexOf('devOnlySwitches(app.isPackaged, process.platform)');
        expect(applied).toBeGreaterThan(-1);
        expect(main).toContain('app.commandLine.appendSwitch(name)');
        expect(applied).toBeLessThan(main.indexOf('app.requestSingleInstanceLock()'));
    });

    it('creates windows only in main.ts', () => {
        for (const file of [
            'menu.ts',
            'protocol.ts',
            'security.ts',
            'assets.ts',
            'policy.ts',
            'recovery.ts',
        ]) {
            expect(read(`src/main/${file}`)).not.toContain('new BrowserWindow');
        }
    });
});

describe('preload (DesktopBridge)', () => {
    const preload = read('src/preload/preload.ts');

    it('exposes one named bridge, never ipcRenderer itself', () => {
        expect(preload.match(/exposeInMainWorld\(/g)).toHaveLength(1);
        expect(preload).toContain("contextBridge.exposeInMainWorld('fateboard', {");
        // ipcRenderer only as a receiver of calls (invoke / on / removeListener), never as a value
        expect(preload).not.toMatch(/:\s*ipcRenderer\s*[,}]/);
        expect(preload).not.toMatch(/ipcRenderer\.send(Sync)?\(/);
    });
});
