/**
 * Opening a `.fateboard` file from the operating system (installed PWA, manifest `file_handlers`, Chromium):
 * the files arrive through `window.launchQueue`. Each one goes to `open` (the same import as File > Open).
 */
interface LaunchParams {
    files?: readonly { getFile: () => Promise<File> }[];
}
interface LaunchQueue {
    setConsumer: (consumer: (params: LaunchParams) => void) => void;
}

let consuming = false;

export function consumeLaunchedFiles(open: (file: File) => Promise<unknown>): void {
    const queue = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue;
    if (consuming || !queue) return;
    consuming = true;
    queue.setConsumer((params) => {
        void (async () => {
            for (const handle of params.files ?? []) {
                try {
                    await open(await handle.getFile());
                } catch (error) {
                    console.error('[pwa] could not open the launched file:', error);
                }
            }
        })();
    });
}
