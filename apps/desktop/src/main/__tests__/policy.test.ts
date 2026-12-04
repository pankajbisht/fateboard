import { describe, expect, it } from 'vitest';
import {
    APP_START_URL,
    devOnlySwitches,
    devUserDataDir,
    hasDebugSwitch,
    isAppUrl,
    isPermissionAllowed,
    isSafeExternalUrl,
    SECURE_WEB_PREFERENCES,
} from '../policy';

describe('policy: webPreferences', () => {
    it('keeps every window sandboxed, isolated and without Node.js', () => {
        expect(SECURE_WEB_PREFERENCES).toEqual({
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            nodeIntegrationInWorker: false,
            nodeIntegrationInSubFrames: false,
            webSecurity: true,
            allowRunningInsecureContent: false,
            experimentalFeatures: false,
            webviewTag: false,
            navigateOnDragDrop: false,
            safeDialogs: true,
        });
        expect(Object.isFrozen(SECURE_WEB_PREFERENCES)).toBe(true);
    });
});

describe('policy: isAppUrl', () => {
    it.each([APP_START_URL, 'app://fateboard/', 'app://fateboard/assets/x.js?v=1#a'])(
        'accepts %s',
        (url) => expect(isAppUrl(url)).toBe(true),
    );
    it.each([
        'app://evil/draw',
        'app://fateboard.evil/draw',
        'file:///etc/passwd',
        'https://fateboard/draw',
        'http://localhost:5173/',
        'javascript:alert(1)',
        'not a url',
        '',
    ])('rejects %s', (url) => expect(isAppUrl(url)).toBe(false));
});

describe('policy: isSafeExternalUrl', () => {
    it.each(['https://www.fateboard.com/help', 'mailto:support@example.com'])('opens %s', (url) =>
        expect(isSafeExternalUrl(url)).toBe(true),
    );
    it.each([
        'http://example.com',
        'https://user:pw@example.com',
        'file:///C:/Windows/System32/calc.exe',
        'smb://server/share',
        'javascript:alert(1)',
        'ms-msdt:/id',
        'app://fateboard/draw',
        'nonsense',
    ])('drops %s', (url) => expect(isSafeExternalUrl(url)).toBe(false));
});

describe('policy: permissions', () => {
    const app = 'app://fateboard/draw';
    it('allows only what the editor uses', () => {
        expect(isPermissionAllowed('clipboard-sanitized-write', app)).toBe(true);
        expect(isPermissionAllowed('fullscreen', app)).toBe(true);
        expect(isPermissionAllowed('media', app, { mediaTypes: ['audio'] })).toBe(true);
    });
    it.each([
        ['media', { mediaTypes: ['video'] }],
        ['media', { mediaTypes: ['audio', 'video'] }],
        ['media', {}],
        ['geolocation', {}],
        ['notifications', {}],
        ['clipboard-read', {}],
        ['hid', {}],
        ['serial', {}],
        ['openExternal', {}],
    ])('denies %s %j', (permission, details) =>
        expect(isPermissionAllowed(permission, app, details)).toBe(false),
    );
    it('denies everything to a page that is not ours', () => {
        expect(isPermissionAllowed('fullscreen', 'https://example.com')).toBe(false);
        expect(isPermissionAllowed('media', 'file:///x.html', { mediaTypes: ['audio'] })).toBe(
            false,
        );
    });
});

describe('policy: debug switches', () => {
    it('detects Chromium remote debugging and Node inspect switches', () => {
        for (const name of [
            'remote-debugging-port',
            'remote-debugging-pipe',
            'inspect',
            'inspect-brk',
        ]) {
            expect(hasDebugSwitch((s) => s === name)).toBe(true);
        }
        expect(hasDebugSwitch(() => false)).toBe(false);
    });
});

describe('policy: dev-only switches', () => {
    it('mocks the macOS keychain only in unpacked runs', () => {
        expect(devOnlySwitches(false, 'darwin')).toEqual(['use-mock-keychain']);
        expect(devOnlySwitches(false, 'win32')).toEqual([]);
        for (const platform of ['darwin', 'win32', 'linux'] as const) {
            expect(devOnlySwitches(true, platform)).toEqual([]);
        }
    });
});

describe('policy: dev user data', () => {
    const join = (...parts: string[]) => parts.join('/');
    it('keeps unpacked runs out of the installed app profile', () => {
        expect(devUserDataDir(false, '/data', undefined, join)).toBe('/data/Fateboard-dev');
        expect(devUserDataDir(false, '/data', '  ', join)).toBe('/data/Fateboard-dev');
        expect(devUserDataDir(false, '/data', '/tmp/e2e-1', join)).toBe('/tmp/e2e-1');
    });
    it('never lets a packaged app be redirected', () => {
        expect(devUserDataDir(true, '/data', '/tmp/evil', join)).toBeNull();
    });
});
