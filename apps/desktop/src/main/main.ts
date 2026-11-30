/**
 * Electron main process. Small on purpose: it serves the bundled web build, locks the window down and
 * handles OS-level app behaviour. Editor logic never lives here (apps/web/docs/DESKTOP.md §3).
 */
import path from 'node:path';
import { app, BrowserWindow, Menu, protocol, session, shell } from 'electron';
import { menuTemplate } from './menu';
import {
    APP_START_URL,
    devOnlySwitches,
    devUserDataDir,
    hasDebugSwitch,
    SECURE_WEB_PREFERENCES,
} from './policy';
import { APP_SCHEME_PRIVILEGES, registerAppProtocol } from './protocol';
import { isCrash, planReload } from './recovery';
import { installSecurityHandlers } from './security';

if (app.isPackaged && hasDebugSwitch((name) => app.commandLine.hasSwitch(name))) {
    console.error('[desktop] refusing to start with a debugging switch');
    app.exit(1);
}

// Before the single-instance lock, which is tied to the user-data folder.
const userData = devUserDataDir(
    app.isPackaged,
    app.getPath('appData'),
    process.env.FATEBOARD_USER_DATA_DIR,
    path.join,
);
if (userData) app.setPath('userData', userData);

for (const name of devOnlySwitches(app.isPackaged, process.platform)) {
    app.commandLine.appendSwitch(name);
}

protocol.registerSchemesAsPrivileged([APP_SCHEME_PRIVILEGES]);
app.enableSandbox();

// Main-process errors are logged, never shown as a raw stack dialog; the app keeps running.
process.on('uncaughtException', (error) => console.error('[desktop] uncaught exception', error));
process.on('unhandledRejection', (reason) =>
    console.error('[desktop] unhandled rejection', reason),
);

let mainWindow: BrowserWindow | null = null;

/** The copied web build: inside the app archive when packaged, apps/desktop/renderer in development. */
function rendererRoot(): string {
    return path.join(app.getAppPath(), 'renderer');
}

function createMainWindow(): BrowserWindow {
    const window = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 800,
        minHeight: 600,
        show: false,
        title: 'Fateboard',
        backgroundColor: '#ffffff',
        webPreferences: { ...SECURE_WEB_PREFERENCES },
    });
    window.once('ready-to-show', () => window.show());

    // A crashed editor page is reloaded (autosave offers a restore), at most MAX_RELOADS times a minute.
    let reloads: number[] = [];
    window.webContents.on('render-process-gone', (_event, details) => {
        if (!isCrash(details.reason)) return;
        console.error(`[desktop] editor page gone: ${details.reason} (exit ${details.exitCode})`);
        const plan = planReload(reloads, Date.now());
        reloads = plan.recent;
        if (plan.reload && !window.isDestroyed()) void window.loadURL(APP_START_URL);
    });
    window.on('unresponsive', () => console.error('[desktop] editor page is not responding'));
    window.on('closed', () => {
        if (mainWindow === window) mainWindow = null;
    });
    void window.loadURL(APP_START_URL);
    return window;
}

function focusMainWindow(): void {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', focusMainWindow);

    app.whenReady()
        .then(() => {
            registerAppProtocol(session.defaultSession, rendererRoot());
            installSecurityHandlers(app, session.defaultSession, shell);
            const template = menuTemplate(process.platform, app.isPackaged);
            Menu.setApplicationMenu(template ? Menu.buildFromTemplate(template) : null);
            mainWindow = createMainWindow();
        })
        .catch((error: unknown) => {
            console.error('[desktop] start-up failed', error);
            app.exit(1);
        });

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow();
    });

    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });
}
