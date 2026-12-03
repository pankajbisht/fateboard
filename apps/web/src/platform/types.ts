import type { LocalAiAnswer, LocalAiRequest } from './bridge';

/**
 * The platform port (docs/PLATFORMS.md §3.1, DESKTOP.md D0, 2026-12-01): what the editor asks of where it runs.
 * One implementation per shell; the UI reads `can.*` instead of sniffing the environment.
 */
export interface OpenedFile {
    name: string;
    bytes: ArrayBuffer;
}

export interface SaveRequest {
    bytes: Uint8Array;
    suggestedName: string;
    type: string;
}

export interface Platform {
    target: 'web' | 'desktop';
    can: { saveInPlace: boolean; recentFiles: boolean; nativeMenu: boolean; localAi: boolean };
    files: {
        /** A file the user picks; null when cancelled. */
        open: (accept: string) => Promise<OpenedFile | null>;
        /** Save: in place when the board came from a file (desktop), else a download / Save As. */
        save: (req: SaveRequest) => Promise<boolean>;
        saveAs: (req: SaveRequest) => Promise<boolean>;
        recent: () => Promise<{ name: string; path: string }[]>;
        openRecent: (path: string) => Promise<OpenedFile | null>;
        /** A new board: the next Save asks where again. */
        forget: () => void;
    };
    window: { setTitle: (title: string) => void; setDirty: (dirty: boolean) => void };
    onOpenFile: (handler: (file: OpenedFile) => void) => () => void;
    onMenuCommand: (handler: (command: string) => void) => () => void;
    onToolRequest: (handler: (req: { tool: string; args: unknown }) => unknown) => () => void;
    /** Never rejects. Only offered when `can.localAi`. */
    askLocalAi: (req: LocalAiRequest) => Promise<LocalAiAnswer>;
}
