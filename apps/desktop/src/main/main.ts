/**
 * Electron main process. Small on purpose: it serves the bundled web build, locks the window down and
 * handles OS-level app behaviour. Editor logic never lives here (apps/web/docs/DESKTOP.md §3).
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
    app,
    BrowserWindow,
    dialog,
    ipcMain,
    Menu,
    protocol,
    screen,
    session,
    shell,
    clipboard,
    type MessageBoxOptions,
} from 'electron';
import { fileFromArgv, parseRecent, type RecentFile } from './files';
import { CHANNELS, registerIpc } from './ipc';
import { createLocalAi, ollamaPlaces, startOllama } from './localAi';
import { menuTemplate } from './menu';
import { startMcpServer } from './mcp';
import { claudeCodeCommand, parseMcpSettings, type McpSettings } from './mcpPolicy';
import { restoreWindowState, type WindowState } from './windowState';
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

/** Small JSON files in the user-data folder (recent boards, window state); a broken file reads as nothing. */
const userFile = (name: string) => path.join(app.getPath('userData'), name);
const readJson = (name: string): unknown => {
    try {
        return JSON.parse(readFileSync(userFile(name), 'utf8'));
    } catch {
        return undefined;
    }
};
const writeJson = (name: string, value: unknown) => {
    try {
        writeFileSync(userFile(name), JSON.stringify(value));
    } catch (error) {
        console.error(`[desktop] could not save ${name}`, error);
    }
};

// Local AI (Ollama on this computer), used only when the user asks for it in the Character Studio
const listDir = (dir: string) => {
    try {
        return readdirSync(dir);
    } catch {
        return [];
    }
};
const localAi = createLocalAi({
    fetch: (url, init) => fetch(url, init),
    find: () =>
        ollamaPlaces(process.platform, app.getPath('home'), process.env.LOCALAPPDATA, listDir).find(
            (p) => existsSync(p),
        ) ?? null,
    start: (program) => startOllama(spawn, program, process.env),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});
app.on('will-quit', () => localAi.stop());

const bridge = registerIpc({
    ipcMain,
    dialog,
    window: () => mainWindow,
    recent: {
        load: () => parseRecent(readJson('recent.json')),
        save: (list: RecentFile[]) => writeJson('recent.json', list),
    },
    addRecentDocument: (p) => app.addRecentDocument(p),
    askAi: (raw) => localAi.ask(raw),
});

// Local MCP server (Claude drawing into the board), off until the user turns it on (PLATFORMS.md §10.2)
let mcp: McpSettings | null = null;
let stopMcp: (() => Promise<void>) | null = null;
const mcpSettings = () =>
    (mcp ??= parseMcpSettings(readJson('mcp.json'), () => randomBytes(24).toString('hex')));
async function applyMcp(): Promise<void> {
    await stopMcp?.();
    stopMcp = null;
    const s = mcpSettings();
    writeJson('mcp.json', s);
    if (!s.enabled) return;
    try {
        stopMcp = await startMcpServer(s, (tool, args) => bridge.askPage(tool, args));
    } catch (error) {
        console.error('[desktop] the MCP server did not start', error);
        void dialog.showMessageBox({
            type: 'error',
            message: 'Claude could not be connected',
            detail: `Port ${s.port} is in use by another program.`,
        });
    }
}
async function claudeConnection(): Promise<void> {
    const s = mcpSettings();
    const w = mainWindow;
    const ask = (o: MessageBoxOptions) =>
        w ? dialog.showMessageBox(w, o) : dialog.showMessageBox(o);
    if (!s.enabled) {
        const r = await ask({
            type: 'question',
            buttons: ['Turn on', 'Cancel'],
            defaultId: 0,
            cancelId: 1,
            message: 'Let Claude draw in Fateboard?',
            detail: 'Claude Code and Claude Desktop can read the open page and add diagrams to it. Fateboard listens on this computer only, and only to clients that have its secret key.',
        });
        if (r.response !== 0) return;
        s.enabled = true;
        await applyMcp();
    }
    const r = await ask({
        type: 'info',
        buttons: ['Copy command', 'Turn off', 'Close'],
        defaultId: 0,
        cancelId: 2,
        message: 'Claude connection is on',
        detail: `In a terminal, run this once to connect Claude Code:\n\n${claudeCodeCommand(s)}\n\nKeep the key secret: it lets a program draw in your boards.`,
    });
    if (r.response === 0) void clipboard.writeText(claudeCodeCommand(s));
    if (r.response === 1) {
        s.enabled = false;
        await applyMcp();
    }
}

// macOS opens files through an event (also before the app is ready): queued until the page listens
app.on('open-file', (event, filePath) => {
    event.preventDefault();
    void bridge.openFromOs(filePath);
});

/** The copied web build: inside the app archive when packaged, apps/desktop/renderer in development. */
function rendererRoot(): string {
    return path.join(app.getAppPath(), 'renderer');
}

function createMainWindow(): BrowserWindow {
    const state = restoreWindowState(
        readJson('window-state.json'),
        screen.getAllDisplays().map((d) => d.workArea),
    );
    const window = new BrowserWindow({
        ...(state.x !== undefined && state.y !== undefined ? { x: state.x, y: state.y } : {}),
        width: state.width,
        height: state.height,
        minWidth: 800,
        minHeight: 600,
        show: false,
        title: 'Fateboard',
        backgroundColor: '#ffffff',
        // the sandboxed preload exposes only the DesktopBridge (DESKTOP.md §3, D2 2026-12-01)
        webPreferences: {
            ...SECURE_WEB_PREFERENCES,
            preload: path.join(app.getAppPath(), 'dist', 'preload', 'preload.js'),
        },
    });
    window.once('ready-to-show', () => {
        if (state.maximized) window.maximize();
        window.show();
    });
    window.webContents.on('did-start-loading', () => bridge.pageGone());

    // unsaved changes (not saved to a file): ask before closing; the autosave keeps the board either way
    let closing = false;
    window.on('close', (event) => {
        const saved: WindowState = { ...window.getNormalBounds(), maximized: window.isMaximized() };
        writeJson('window-state.json', saved);
        if (closing || !bridge.isDirty()) return;
        const choice = dialog.showMessageBoxSync(window, {
            type: 'warning',
            buttons: ['Close', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
            message: 'Close without saving the board to a file?',
            detail: 'Fateboard keeps your board and opens it next time. Save it (Ctrl+S) to keep a file you can share.',
        });
        if (choice === 0) closing = true;
        else event.preventDefault();
    });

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
    app.on('second-instance', (_event, argv) => {
        focusMainWindow();
        const file = fileFromArgv(argv);
        if (file) void bridge.openFromOs(file);
    });

    app.whenReady()
        .then(() => {
            registerAppProtocol(session.defaultSession, rendererRoot());
            installSecurityHandlers(app, session.defaultSession, shell);
            const template = menuTemplate(
                process.platform,
                app.isPackaged,
                (command) => mainWindow?.webContents.send(CHANNELS.menu, command),
                () => void claudeConnection(),
            );
            void applyMcp();
            Menu.setApplicationMenu(template ? Menu.buildFromTemplate(template) : null);
            mainWindow = createMainWindow();
            const launched = fileFromArgv(process.argv);
            if (launched) void bridge.openFromOs(launched);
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
