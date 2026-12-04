import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

/**
 * The page's only way to the shell (DESKTOP.md §3): named functions of the shell-neutral DesktopBridge, each one an
 * `ipcRenderer.invoke` (or a listener the page can remove). `ipcRenderer` itself is never exposed.
 */
type Listener = (value: unknown) => void;

const listen = (channel: string) => (handler: Listener) => {
    const relay = (_e: IpcRendererEvent, value: unknown) => handler(value);
    ipcRenderer.on(channel, relay);
    return () => {
        ipcRenderer.removeListener(channel, relay);
    };
};
const onOpenFile = listen('fb:open-file');

contextBridge.exposeInMainWorld('fateboard', {
    version: 1,
    openFile: () => ipcRenderer.invoke('fb:open'),
    saveFile: (req: { bytes: ArrayBuffer; suggestedName: string; path: string | null }) =>
        ipcRenderer.invoke('fb:save', {
            bytes: req?.bytes,
            suggestedName: String(req?.suggestedName ?? ''),
            path: typeof req?.path === 'string' ? req.path : null,
        }),
    recentFiles: () => ipcRenderer.invoke('fb:recent'),
    openRecent: (path: string) => ipcRenderer.invoke('fb:open-recent', String(path)),
    /** A local model fills in a form from a text (localAi.ts decides where and which model). */
    askLocalAi: (req: { system: string; prompt: string; schema: unknown }) =>
        ipcRenderer.invoke('fb:local-ai', {
            system: String(req?.system ?? ''),
            prompt: String(req?.prompt ?? ''),
            schema: req?.schema,
        }),
    setTitle: (title: string) => void ipcRenderer.invoke('fb:title', String(title)),
    setDirty: (dirty: boolean) => void ipcRenderer.invoke('fb:dirty', dirty === true),
    onOpenFile: (handler: Listener) => {
        const off = onOpenFile(handler);
        void ipcRenderer.invoke('fb:ready'); // files that arrived before the page was ready come now
        return off;
    },
    onMenuCommand: listen('fb:menu'),
    /** MCP tool calls (Claude drawing into the board): the page answers each one. */
    onToolRequest: (handler: (req: { tool: string; args: unknown }) => unknown) =>
        listen('fb:tool')((raw) => {
            const req = raw as { id: string; tool: string; args: unknown };
            void Promise.resolve()
                .then(() => handler({ tool: String(req.tool), args: req.args }))
                .then(
                    (value) =>
                        ipcRenderer.invoke('fb:tool-result', { id: req.id, ok: true, value }),
                    (error: unknown) =>
                        ipcRenderer.invoke('fb:tool-result', {
                            id: req.id,
                            ok: false,
                            error: error instanceof Error ? error.message : String(error),
                        }),
                );
        }),
});
