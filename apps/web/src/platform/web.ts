import type { OpenedFile, Platform, SaveRequest } from './types';

/** How long a `cancel` waits for a `change` that proves a file was chosen after all. */
const CANCEL_WAIT_MS = 300;

/** The browser: a file input to open, a download to save (no paths, no recent files, no native menu). */
const pick = (accept: string) =>
    new Promise<OpenedFile | null>((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        input.hidden = true;
        document.body.appendChild(input);
        let chosen = false;
        input.addEventListener('change', async () => {
            chosen = true;
            input.remove();
            const file = input.files?.[0];
            resolve(file ? { name: file.name, bytes: await file.arrayBuffer() } : null);
        });
        // Firefox can fire `cancel` just before the `change` of a chosen file (BUG-297)
        input.addEventListener('cancel', () =>
            setTimeout(() => {
                if (chosen) return;
                input.remove();
                resolve(null);
            }, CANCEL_WAIT_MS),
        );
        input.click();
    });

const download = async (req: SaveRequest) => {
    const url = URL.createObjectURL(
        new Blob([req.bytes as Uint8Array<ArrayBuffer>], { type: req.type }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = req.suggestedName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
};

export const webPlatform: Platform = {
    target: 'web',
    can: { saveInPlace: false, recentFiles: false, nativeMenu: false, localAi: false },
    files: {
        open: pick,
        save: download,
        saveAs: download,
        recent: async () => [],
        openRecent: async () => null,
        forget: () => {},
    },
    window: { setTitle: (title) => void (document.title = title), setDirty: () => {} },
    onOpenFile: () => () => {},
    onMenuCommand: () => () => {},
    onToolRequest: () => () => {},
    askLocalAi: async () => ({
        ok: false,
        error: { code: 'not-installed', message: 'The local AI needs the desktop app.' },
    }),
};
