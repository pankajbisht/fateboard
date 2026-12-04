/**
 * The ONLY contract between the page and a desktop shell (docs/DESKTOP.md §3, D0 2026-12-01). Shell-neutral: plain
 * data in and out (strings, numbers, ArrayBuffer), no Electron / Node / Tauri types, so the shell can be swapped.
 * The Electron preload exposes it as `window.fateboard`.
 */
export interface DesktopFile {
    /** file name with its extension */
    name: string;
    /** where it lives on disk (opaque to the page: only handed back to the shell) */
    path: string;
    bytes: ArrayBuffer;
}

/** A text and the form (JSON schema) a local model fills in. */
export interface LocalAiRequest {
    system: string;
    prompt: string;
    schema: Record<string, unknown>;
}

/** The filled-in form as JSON text, or what went wrong (`message` is for the user). */
export type LocalAiAnswer =
    { ok: true; value: string } | { ok: false; error: { code: string; message: string } };

export interface DesktopBridge {
    version: 1;
    /** Shows the OS open dialog. Null when cancelled. */
    openFile: () => Promise<DesktopFile | null>;
    /** Writes `bytes` to `path` (Save), or asks where (Save As / no path yet). Null when cancelled. */
    saveFile: (req: {
        bytes: ArrayBuffer;
        suggestedName: string;
        path: string | null;
    }) => Promise<{ name: string; path: string } | null>;
    recentFiles: () => Promise<{ name: string; path: string }[]>;
    openRecent: (path: string) => Promise<DesktopFile | null>;
    setTitle: (title: string) => void;
    /** Unsaved changes since the last save to a file: the shell asks before closing. */
    setDirty: (dirty: boolean) => void;
    /** A file opened from the OS (double-click, Open With, a second launch, dropped on the dock icon). */
    onOpenFile: (handler: (file: DesktopFile) => void) => () => void;
    /** A native menu item: a command id (`file.new`, `file.open`, `file.save`, `file.saveAs`, …). */
    onMenuCommand: (handler: (command: string) => void) => () => void;
    /** MCP tool calls (Claude drawing into the board, PLATFORMS.md §10.2): the page answers each one. */
    onToolRequest?: (handler: (req: { tool: string; args: unknown }) => unknown) => () => void;
    /** A model on this computer (the shell picks which one and where). Missing in older shells. */
    askLocalAi?: (req: LocalAiRequest) => Promise<LocalAiAnswer>;
}

/** The bridge, when the page runs in a desktop shell that provides a known version. */
export function desktopBridge(): DesktopBridge | null {
    const b = (globalThis as { fateboard?: Partial<DesktopBridge> }).fateboard;
    return b && b.version === 1 && typeof b.openFile === 'function' ? (b as DesktopBridge) : null;
}
