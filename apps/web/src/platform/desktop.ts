import type { DesktopBridge, DesktopFile, LocalAiAnswer } from './bridge';
import type { OpenedFile, Platform, SaveRequest } from './types';

const AI_FAILED: LocalAiAnswer = {
    ok: false,
    error: { code: 'failed', message: 'The local AI could not answer. Try again.' },
};

/**
 * The desktop shell (Electron now, Tauri later) through `window.fateboard` (DesktopBridge). Remembers the path
 * of the board's file, so Save writes in place and Save As asks.
 */
export function desktopPlatform(bridge: DesktopBridge): Platform {
    let currentPath: string | null = null;
    const opened = (f: DesktopFile | null): OpenedFile | null => {
        if (!f) return null;
        currentPath = /\.fateboard$/i.test(f.name) ? f.path : null; // a picture is imported, not "the file"
        return { name: f.name, bytes: f.bytes };
    };
    const save = async (req: SaveRequest, path: string | null) => {
        try {
            const bytes = req.bytes.slice().buffer as ArrayBuffer;
            const saved = await bridge.saveFile({ bytes, suggestedName: req.suggestedName, path });
            if (!saved) return false;
            currentPath = saved.path;
            bridge.setDirty(false);
            bridge.setTitle(`${saved.name} — Fateboard`);
            return true;
        } catch (error) {
            console.error('[platform] save failed', error);
            return false;
        }
    };
    return {
        target: 'desktop',
        can: {
            saveInPlace: true,
            recentFiles: true,
            nativeMenu: true,
            localAi: typeof bridge.askLocalAi === 'function',
        },
        files: {
            open: async () => opened(await bridge.openFile()),
            save: (req) => save(req, currentPath),
            saveAs: (req) => save(req, null),
            recent: () => bridge.recentFiles(),
            openRecent: async (path) => opened(await bridge.openRecent(path)),
            forget: () => {
                currentPath = null;
            },
        },
        window: { setTitle: (t) => bridge.setTitle(t), setDirty: (d) => bridge.setDirty(d) },
        onOpenFile: (handler) => bridge.onOpenFile((f) => handler(opened(f)!)),
        onMenuCommand: (handler) => bridge.onMenuCommand(handler),
        onToolRequest: (handler) => bridge.onToolRequest?.(handler) ?? (() => {}),
        askLocalAi: async (req) => {
            try {
                return (await bridge.askLocalAi?.(req)) ?? AI_FAILED;
            } catch (error) {
                console.error('[platform] local AI failed', error);
                return AI_FAILED;
            }
        },
    };
}
