import { useEffect } from 'react';
import { useStore } from '@store';
import { importFile } from '@/feature/import';
import { boardCopyIsNewest, pastedPictures } from '@/lib/clipboard/systemClip';
import { canvasKeysBlocked } from '@/lib/keyboard/modalOpen';

type Point = { x: number; y: number };

/** Several files at once are laid out as a small staircase (px on the board), so none hides another. */
const STEP = 24;
const PROJECT = /\.(fateboard|json)$/i;

const isTyping = (target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    return (
        el?.tagName === 'INPUT' ||
        el?.tagName === 'TEXTAREA' ||
        el?.tagName === 'SELECT' ||
        !!el?.isContentEditable
    );
};

const carriesFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

/** Files onto the board, one after another: each picture is its own undo step. A project asks first (it replaces all). */
async function addFiles(files: File[], at?: Point): Promise<void> {
    let placed = 0;
    for (const file of files) {
        const { canvas, pages, confirmDialog } = useStore.getState();
        if (!canvas) return;
        if (PROJECT.test(file.name)) {
            const hasContent = canvas.getObjects().length > 0 || (pages?.length ?? 0) > 1;
            const open =
                !hasContent ||
                (await confirmDialog({
                    title: 'Open this project?',
                    message: `"${file.name}" replaces the board you have open.`,
                    confirmLabel: 'Open project',
                    tone: 'danger',
                }));
            if (open) await importFile(canvas, file);
            return; // pictures dropped with a project would land on the new one
        }
        const base = at ?? canvas.getVpCenter();
        const shift = STEP * placed++;
        await importFile(canvas, file, { x: base.x + shift, y: base.y + shift });
    }
}

/**
 * Files from outside the app: Ctrl+V pastes a copied picture (screenshot, web page, Finder / Explorer) and files can be
 * dropped on the editor. The `paste` event decides between an outside picture and the board's own copy, so
 * `useKeyboardShortcuts` leaves Ctrl+V to the browser (`browserEvent` in EditBarConfig).
 */
export function useBoardFiles(): void {
    useEffect(() => {
        const busy = () => {
            const s = useStore.getState();
            return canvasKeysBlocked() || !!s.isPageSwitching || !!s._isRestoring;
        };

        const onPaste = (e: ClipboardEvent) => {
            if (isTyping(e.target) || busy()) return;
            const pictures = pastedPictures(e.clipboardData);
            if (pictures.length && !boardCopyIsNewest(e.clipboardData)) {
                e.preventDefault();
                void addFiles(pictures);
                return;
            }
            if (!useStore.getState().clipboard) return;
            e.preventDefault();
            useStore.getState().runCommand('paste');
        };

        // the browser opens a dropped file in place of the editor unless both events are cancelled
        const onDragOver = (e: DragEvent) => {
            if (!carriesFiles(e)) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = busy() ? 'none' : 'copy';
        };
        const onDrop = (e: DragEvent) => {
            if (!carriesFiles(e)) return;
            e.preventDefault();
            const { canvas } = useStore.getState();
            if (!canvas || busy()) return;
            const onBoard = e.target instanceof Node && canvas.wrapperEl?.contains(e.target);
            const point = onBoard ? canvas.getScenePoint(e) : undefined;
            void addFiles(Array.from(e.dataTransfer?.files ?? []), point);
        };

        document.addEventListener('paste', onPaste);
        window.addEventListener('dragover', onDragOver);
        window.addEventListener('drop', onDrop);
        return () => {
            document.removeEventListener('paste', onPaste);
            window.removeEventListener('dragover', onDragOver);
            window.removeEventListener('drop', onDrop);
        };
    }, []);
}
