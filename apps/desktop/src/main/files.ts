import { copyFile, open, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';

/**
 * Board files on disk (DESKTOP.md D2, 2026-12-01): the open / save dialogs' filters, size limits, an atomic write
 * (a temporary file, then a rename: a crash never leaves half a board), the recent list and the file a launch
 * names. Pure helpers are unit-tested; the two IO functions are thin.
 */
export const MAX_FILE_BYTES = 512 * 1024 * 1024;
export const MAX_RECENT = 10;

export const OPEN_FILTERS = [
    {
        name: 'Fateboard boards and pictures',
        extensions: ['fateboard', 'json', 'png', 'jpg', 'jpeg', 'webp', 'svg'],
    },
];
export const SAVE_FILTERS = [{ name: 'Fateboard board', extensions: ['fateboard'] }];

export interface RecentFile {
    name: string;
    path: string;
}

/** A file the editor can open (by extension). */
export const isOpenablePath = (p: string) => /\.(fateboard|json|png|jpe?g|webp|svg)$/i.test(p);

/** A Windows device path (`\\\\.\\…`, `\\\\?\\…`): never a board the user picked. */
export const isDevicePath = (p: string) => /^[\\/]{2}[.?][\\/]/.test(p);

/** `board` → `board.fateboard`; a name that has it stays. */
export const withBoardExtension = (p: string) => (/\.fateboard$/i.test(p) ? p : `${p}.fateboard`);

/** A safe default file name from what the page suggests (no folders, no odd characters). */
export function safeFileName(suggested: unknown): string {
    const base = typeof suggested === 'string' ? path.basename(suggested) : '';
    const clean = Array.from(base)
        .filter((ch) => ch.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(ch))
        .join('')
        .trim()
        .slice(0, 120);
    return withBoardExtension(clean || 'drawing');
}

/** The newest first, each path once, at most MAX_RECENT. */
export function addRecent(list: readonly RecentFile[], file: RecentFile): RecentFile[] {
    return [file, ...list.filter((f) => f.path !== file.path)].slice(0, MAX_RECENT);
}

/** A stored recent list, checked. */
export function parseRecent(raw: unknown): RecentFile[] {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter(
            (f): f is RecentFile =>
                !!f &&
                typeof f === 'object' &&
                typeof (f as RecentFile).path === 'string' &&
                typeof (f as RecentFile).name === 'string' &&
                isOpenablePath((f as RecentFile).path),
        )
        .slice(0, MAX_RECENT);
}

/** The board a launch asks to open (Windows / Linux pass it as an argument), if any. */
export function fileFromArgv(argv: readonly string[]): string | null {
    for (let i = argv.length - 1; i >= 1; i--) {
        const a = argv[i];
        if (a && !a.startsWith('-') && /\.fateboard$/i.test(a)) return a;
    }
    return null;
}

/** Reads a board or picture (size-capped). Rejects when it is missing, too big or not openable. */
export async function readBoardFile(
    p: string,
): Promise<{ name: string; path: string; bytes: ArrayBuffer }> {
    if (!isOpenablePath(p) || isDevicePath(p)) throw new Error('This file type cannot be opened.');
    const info = await stat(p);
    if (!info.isFile() || info.size > MAX_FILE_BYTES)
        throw new Error('This file is too big to open.');
    const data = await readFile(p);
    const bytes = new Uint8Array(data).buffer; // a copy: the page gets its own ArrayBuffer
    return { name: path.basename(p), path: p, bytes };
}

/**
 * Writes through a temporary file next to the target, flushed to disk, then renames it over the target. With
 * `backup`, the file being replaced is kept as `<name>.bak`.
 */
export async function writeAtomic(
    p: string,
    bytes: Uint8Array,
    o: { backup?: boolean } = {},
): Promise<void> {
    const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
    try {
        const handle = await open(tmp, 'w');
        try {
            await handle.writeFile(bytes);
            await handle.sync();
        } finally {
            await handle.close();
        }
        if (o.backup)
            await copyFile(p, `${p}.bak`).catch((error: NodeJS.ErrnoException) => {
                if (error.code !== 'ENOENT') console.warn('[desktop] no backup of', p, error);
            });
        await rename(tmp, p);
    } catch (error) {
        await rm(tmp, { force: true });
        throw error;
    }
}
