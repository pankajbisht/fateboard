/**
 * Security policy of the desktop shell, as pure functions (no Electron import) so every rule is unit tested.
 * Wiring into Electron lives in security.ts. Plan: apps/web/docs/DESKTOP.md §5.2.
 */

/** The page is served from this origin only (custom protocol, never file:// or http). */
export const APP_SCHEME = 'app';
export const APP_HOST = 'fateboard';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
/** First page the window opens: the editor. */
export const APP_START_URL = `${APP_ORIGIN}/draw`;

/**
 * webPreferences for every window. Tests fail if any of these get weaker.
 * The page gets no Node.js, runs in the Chromium sandbox, and is isolated from any preload script.
 */
export const SECURE_WEB_PREFERENCES = Object.freeze({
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

function parseUrl(url: string): URL | null {
    try {
        return new URL(url);
    } catch {
        return null;
    }
}

/** True only for pages of our own bundled app. */
export function isAppUrl(url: string): boolean {
    const parsed = parseUrl(url);
    return parsed !== null && parsed.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST;
}

/** Links the page may open in the system browser / mail app. Everything else is dropped. */
export function isSafeExternalUrl(url: string): boolean {
    const parsed = parseUrl(url);
    if (!parsed) return false;
    if (parsed.protocol === 'https:') return parsed.hostname.length > 0 && parsed.username === '';
    return parsed.protocol === 'mailto:';
}

/**
 * Browser permissions the editor really uses (checked in apps/web/src):
 * clipboard writes (copy), fullscreen (presentation), microphone audio only (symmetry animation).
 * Anything else (camera, location, notifications, HID, serial, …) is denied.
 */
const ALWAYS_ALLOWED = new Set(['clipboard-sanitized-write', 'fullscreen']);

export interface PermissionDetails {
    mediaTypes?: readonly string[];
}

export function isPermissionAllowed(
    permission: string,
    requestingUrl: string,
    details: PermissionDetails = {},
): boolean {
    if (!isAppUrl(requestingUrl)) return false;
    if (ALWAYS_ALLOWED.has(permission)) return true;
    if (permission === 'media') {
        const types = details.mediaTypes ?? [];
        return types.length > 0 && types.every((type) => type === 'audio');
    }
    return false;
}

/**
 * Command-line switches that would let another program attach a debugger to the packaged app. The fuses
 * block Node's --inspect; Chromium's remote debugging needs this check (a packaged app exits on them).
 */
export const DEBUG_SWITCHES = Object.freeze([
    'remote-debugging-port',
    'remote-debugging-pipe',
    'remote-debugging-address',
    'inspect',
    'inspect-brk',
    'inspect-port',
    'js-flags',
]);

export function hasDebugSwitch(hasSwitch: (name: string) => boolean): boolean {
    return DEBUG_SWITCHES.some((name) => hasSwitch(name));
}

/**
 * Chromium switches for UNPACKED development runs only (npm start, E2E). `use-mock-keychain` stops macOS
 * asking for the "Electron Safe Storage" keychain item on every run of an unsigned build; it weakens the
 * on-disk encryption, so a packaged app never gets it (signed builds keep one stable keychain item).
 */
export function devOnlySwitches(isPackaged: boolean, platform: NodeJS.Platform): string[] {
    if (isPackaged) return [];
    return platform === 'darwin' ? ['use-mock-keychain'] : [];
}

/**
 * Where an UNPACKED run keeps its data (null = Electron's default). Dev runs and tests must never share the
 * installed app's profile or its single-instance lock: dev uses "<appData>/Fateboard-dev", and tests pass a
 * fresh folder in FATEBOARD_USER_DATA_DIR. A packaged app ignores both (no env override of user data).
 */
export function devUserDataDir(
    isPackaged: boolean,
    appDataDir: string,
    override: string | undefined,
    join: (...parts: string[]) => string,
): string | null {
    if (isPackaged) return null;
    return override && override.trim() ? override : join(appDataDir, 'Fateboard-dev');
}
