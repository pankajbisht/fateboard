import path from 'node:path';
import type { BrowserWindow, Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import {
    MAX_FILE_BYTES,
    OPEN_FILTERS,
    SAVE_FILTERS,
    addRecent,
    readBoardFile,
    safeFileName,
    withBoardExtension,
    writeAtomic,
    type RecentFile,
} from './files';
import { isAppUrl } from './policy';

/**
 * The bridge's main-process side (DESKTOP.md §3 / D2, 2026-12-01). `ipcMain.handle` only; every handler checks that
 * the sender is the app page and validates its input. The page never names a path the user did not pick: Save
 * writes in place only to a file opened or saved in this session, anything else shows the Save dialog.
 */
export interface IpcDeps {
    ipcMain: IpcMain;
    dialog: Dialog;
    window: () => BrowserWindow | null;
    recent: { load: () => RecentFile[]; save: (list: RecentFile[]) => void };
    addRecentDocument: (p: string) => void;
}

export const CHANNELS = {
    open: 'fb:open',
    save: 'fb:save',
    recent: 'fb:recent',
    openRecent: 'fb:open-recent',
    title: 'fb:title',
    dirty: 'fb:dirty',
    ready: 'fb:ready',
    /** main → page */
    openFile: 'fb:open-file',
    menu: 'fb:menu',
} as const;

type BoardFile = Awaited<ReturnType<typeof readBoardFile>>;

export function registerIpc(d: IpcDeps) {
    const known = new Set<string>();
    let dirty = false;
    let pageReady = false;
    const queue: BoardFile[] = [];

    const fromApp = (e: IpcMainInvokeEvent) => {
        if (!isAppUrl(e.senderFrame?.url ?? '')) throw new Error('refused: not the app page');
    };
    const remember = (p: string) => {
        known.add(p);
        if (/\.fateboard$/i.test(p)) {
            d.recent.save(addRecent(d.recent.load(), { name: path.basename(p), path: p }));
            d.addRecentDocument(p);
        }
    };
    const open = async (p: string): Promise<BoardFile> => {
        const file = await readBoardFile(p);
        remember(p);
        return file;
    };
    const send = (file: BoardFile) => {
        const w = d.window();
        if (pageReady && w && !w.isDestroyed()) w.webContents.send(CHANNELS.openFile, file);
        else queue.push(file);
    };

    d.ipcMain.handle(CHANNELS.open, async (e) => {
        fromApp(e);
        const w = d.window();
        const r = w
            ? await d.dialog.showOpenDialog(w, { properties: ['openFile'], filters: OPEN_FILTERS })
            : await d.dialog.showOpenDialog({ properties: ['openFile'], filters: OPEN_FILTERS });
        return r.canceled || !r.filePaths[0] ? null : open(r.filePaths[0]);
    });

    d.ipcMain.handle(CHANNELS.save, async (e, req: unknown) => {
        fromApp(e);
        const r = req as { bytes?: unknown; suggestedName?: unknown; path?: unknown } | null;
        if (!r || !(r.bytes instanceof ArrayBuffer) || r.bytes.byteLength > MAX_FILE_BYTES)
            throw new Error('refused: not a board');
        let target = typeof r.path === 'string' && known.has(r.path) ? r.path : null;
        if (!target) {
            const w = d.window();
            const options = { defaultPath: safeFileName(r.suggestedName), filters: SAVE_FILTERS };
            const picked = w
                ? await d.dialog.showSaveDialog(w, options)
                : await d.dialog.showSaveDialog(options);
            if (picked.canceled || !picked.filePath) return null;
            target = withBoardExtension(picked.filePath);
        }
        await writeAtomic(target, new Uint8Array(r.bytes));
        remember(target);
        dirty = false;
        return { name: path.basename(target), path: target };
    });

    d.ipcMain.handle(CHANNELS.recent, (e) => {
        fromApp(e);
        return d.recent.load();
    });

    d.ipcMain.handle(CHANNELS.openRecent, (e, p: unknown) => {
        fromApp(e);
        if (typeof p !== 'string' || !d.recent.load().some((f) => f.path === p)) return null;
        return open(p);
    });

    d.ipcMain.handle(CHANNELS.title, (e, title: unknown) => {
        fromApp(e);
        d.window()?.setTitle(
            typeof title === 'string' && title ? title.slice(0, 200) : 'Fateboard',
        );
    });

    d.ipcMain.handle(CHANNELS.dirty, (e, value: unknown) => {
        fromApp(e);
        dirty = value === true;
        d.window()?.setDocumentEdited?.(dirty);
    });

    // the page listens for opened files: send the ones that arrived before it was ready
    d.ipcMain.handle(CHANNELS.ready, (e) => {
        fromApp(e);
        pageReady = true;
        for (const file of queue.splice(0)) send(file);
    });

    return {
        /** A board opened from the OS (file association, a second launch, the dock). */
        openFromOs: async (p: string) => {
            try {
                send(await open(p));
            } catch (error) {
                console.error('[desktop] could not open', p, error);
            }
        },
        isDirty: () => dirty,
        /** A reloaded page subscribes again. */
        pageGone: () => {
            pageReady = false;
        },
    };
}
