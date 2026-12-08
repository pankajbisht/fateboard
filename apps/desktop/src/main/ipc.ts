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
import type { AiAnswer } from './localAi';
import { isAppUrl } from './policy';

/**
 * The bridge's main-process side (DESKTOP.md §3 / D2, 2026-12-01). `ipcMain.handle` only; every handler checks that
 * the sender is the app page and validates its input. The page never names a path the user did not pick: Save
 * writes in place only to a `.fateboard` file opened or saved in this session, anything else shows the Save dialog.
 */
export interface IpcDeps {
    ipcMain: IpcMain;
    dialog: Dialog;
    window: () => BrowserWindow | null;
    recent: { load: () => RecentFile[]; save: (list: RecentFile[]) => void };
    addRecentDocument: (p: string) => void;
    /** The local AI (localAi.ts): validates the request itself, answers with a typed result. */
    askAi: (raw: unknown) => Promise<AiAnswer>;
}

export const CHANNELS = {
    open: 'fb:open',
    save: 'fb:save',
    recent: 'fb:recent',
    openRecent: 'fb:open-recent',
    title: 'fb:title',
    dirty: 'fb:dirty',
    ready: 'fb:ready',
    toolResult: 'fb:tool-result',
    localAi: 'fb:local-ai',
    /** main → page */
    openFile: 'fb:open-file',
    menu: 'fb:menu',
    tool: 'fb:tool',
} as const;

const TOOL_TIMEOUT_MS = 60_000;

type BoardFile = Awaited<ReturnType<typeof readBoardFile>>;

export function registerIpc(d: IpcDeps) {
    const known = new Set<string>();
    let dirty = false;
    let pageReady = false;
    const queue: BoardFile[] = [];
    // MCP tool calls waiting for the page's answer
    let nextId = 1;
    const asked = new Map<
        string,
        {
            resolve: (v: unknown) => void;
            reject: (e: Error) => void;
            timer: ReturnType<typeof setTimeout>;
        }
    >();

    const fromApp = (e: IpcMainInvokeEvent) => {
        if (!isAppUrl(e.senderFrame?.url ?? '')) throw new Error('refused: not the app page');
    };
    // only boards: an opened picture or JSON file is never written over in place
    const remember = (p: string) => {
        if (!/\.fateboard$/i.test(p)) return;
        known.add(p);
        d.recent.save(addRecent(d.recent.load(), { name: path.basename(p), path: p }));
        d.addRecentDocument(p);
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
        await writeAtomic(target, new Uint8Array(r.bytes), { backup: true });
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

    d.ipcMain.handle(CHANNELS.toolResult, (e, raw: unknown) => {
        fromApp(e);
        const r = raw as { id?: unknown; ok?: unknown; value?: unknown; error?: unknown } | null;
        const waiting = typeof r?.id === 'string' ? asked.get(r.id) : undefined;
        if (!r || !waiting) return;
        asked.delete(r.id as string);
        clearTimeout(waiting.timer);
        if (r.ok === true) waiting.resolve(r.value);
        else
            waiting.reject(
                new Error(typeof r.error === 'string' ? r.error : 'The board could not do that.'),
            );
    });

    d.ipcMain.handle(CHANNELS.localAi, (e, raw: unknown) => {
        fromApp(e);
        return d.askAi(raw);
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
        /** An MCP tool call, done by the page (it owns the editor). Rejects when no board is open or it times out. */
        askPage: (tool: string, args: unknown) =>
            new Promise<unknown>((resolve, reject) => {
                const w = d.window();
                if (!pageReady || !w || w.isDestroyed()) {
                    reject(new Error('Fateboard has no board open yet.'));
                    return;
                }
                const id = String(nextId++);
                const timer = setTimeout(() => {
                    asked.delete(id);
                    reject(new Error('Fateboard did not answer in time.'));
                }, TOOL_TIMEOUT_MS);
                asked.set(id, { resolve, reject, timer });
                w.webContents.send(CHANNELS.tool, { id, tool, args });
            }),
        /** A reloaded page subscribes again. */
        pageGone: () => {
            pageReady = false;
        },
    };
}
