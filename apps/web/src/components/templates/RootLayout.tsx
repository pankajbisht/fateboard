import { installErrorLog } from '@/lib/errorLog/errorLog';
import { useStore } from '@/store';
import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { settingsStorage } from '@/lib/storage';
import { DialogHost } from '@/components/organisms/DialogHost';
import { ErrorBoundary } from '@/components/organisms/ErrorBoundary';
import { ToastHost } from '@/components/organisms/ToastHost';
import { applyFabricChrome } from '@/lib/fabricChrome';
import { installLayerBlur } from '@/lib/canvas/layerBlur';
import { installShapeCaching } from '@/lib/canvas/shapeCaching';
import { installPaintStack } from '@/lib/canvas/paintStackRender';
import { installCrispCache } from '@/lib/canvas/crispCache';
import { installMissingImages } from '@/lib/canvas/missingImage';
import '@/lib/fonts/textToolFonts';
import { registerServiceWorker } from '@/lib/pwa/serviceWorker';
import { watchInstallPrompt } from '@/lib/pwa/installPrompt';
import { consumeLaunchedFiles } from '@/lib/pwa/fileLaunch';
import { importFile } from '@/feature/import';
import { platform } from '@/platform';
import {
    newBoard,
    openBoardFile,
    saveBoardAsFile,
    saveBoardFile,
} from '@/components/config/toolbars/fileActions';

/*
 * Layout of the editor routes (store-backed). Loaded as its own lazy chunk (BUG-209) so the store and
 * Fabric never reach the marketing pages (`SiteLayout`). Fabric's selection chrome is applied here,
 * when this chunk loads, which is before any editor route can create a Fabric object.
 */
installErrorLog(); // local error log, first: Settings > App and storage downloads it
applyFabricChrome(); // selection handles readable in light and dark mode
installPaintStack(); // extra fills / strokes, inner shadow, conic and stroke gradients
installLayerBlur(); // objects' `layerBlur` renders and exports (before any canvas draws)
installShapeCaching(); // simple shapes are never cached, after a reload too (BUG-149)
installCrispCache(); // zoomed-in objects draw as vectors instead of a stretched cache (BUG-221)
installMissingImages(); // an image that cannot load stays as a placeholder instead of vanishing (BUG-159)

// Playwright hook (read-only canvas view): only in `vite build --mode e2e`, never in production.
// Loaded here, not in main.tsx, because it imports the store (BUG-209: site pages stay store-free).
if (import.meta.env.MODE === 'e2e') void import('@/test/e2eHook');

watchInstallPrompt(); // early: Chromium fires it soon after load (Settings shows "Install app")

/** The board is ready once the saved project was read and the pages exist (createCanvasSlice mount). */
const boardReady = () =>
    new Promise<NonNullable<ReturnType<typeof useStore.getState>['canvas']>>((resolve) => {
        const check = () => {
            const { canvas, pages } = useStore.getState();
            return canvas && (pages?.length ?? 0) > 0 ? canvas : null;
        };
        const now = check();
        if (now) return resolve(now);
        const stop = useStore.subscribe(() => {
            const canvas = check();
            if (!canvas) return;
            stop();
            resolve(canvas);
        });
    });

/** Offline + installable editor (docs/PLATFORMS.md Phase 1): update toast, files opened from the OS. */
function startPwa() {
    registerServiceWorker((apply) =>
        useStore.getState().showToast({
            message: 'A new version of fateboard is ready.',
            actionLabel: 'Reload',
            onAction: apply,
            duration: 60_000,
        }),
    );
    consumeLaunchedFiles(async (file) => importFile(await boardReady(), file));
    startPlatform();
}

/** The native menu's commands, the same actions as the editor's buttons and keys (DESKTOP.md D3). */
const MENU_COMMANDS: Record<string, () => unknown> = {
    'file.new': () => newBoard(),
    'file.open': () => openBoardFile(),
    'file.save': () => saveBoardFile(),
    'file.saveAs': () => saveBoardAsFile(),
};

/** Desktop shell (DESKTOP.md D2 / D3): files opened from the OS and native menu commands. Inert on the web. */
function startPlatform() {
    const p = platform();
    if (p.target === 'web') return;
    p.window.setTitle('Fateboard');
    p.onOpenFile(async (file) => importFile(await boardReady(), new File([file.bytes], file.name)));
    p.onMenuCommand((command) => void MENU_COMMANDS[command]?.());
    p.onToolRequest(async (req) => {
        await boardReady();
        const { answerBoardTool } = await import('./boardTools');
        return answerBoardTool(req);
    });
}

function RootLayout() {
    const [store, setStore] = useState(false);
    const { pathname } = useLocation();

    useEffect(() => {
        const data = settingsStorage.load() ?? {};
        useStore.getState().hydrate(data);
        setStore(true);
        startPwa();
    }, []);

    return (
        <>
            {store && (
                // a crash shows a recovery screen instead of a blank page; a new route resets it
                <ErrorBoundary key={pathname}>
                    <Outlet />
                </ErrorBoundary>
            )}
            <DialogHost />
            <ToastHost />
        </>
    );
}

export default RootLayout;
