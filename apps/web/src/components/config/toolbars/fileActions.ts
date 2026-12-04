import { useStore } from '@/store';
import { importFile } from '@/feature/import';
import { platform } from '@/platform';
import { saveProjectFile } from '@/lib/fileFormat/fateboardFile';

/** File types the "Open Board" picker accepts (same list as the FileBar input). */
export const OPEN_ACCEPT = '.png,.jpg,.jpeg,.webp,.svg,.pdf,.psd,.fateboard,.json';

/**
 * "New board": starts a new project (one empty page) and deletes the autosaved copy.
 * Asks first (themed dialog) when the board has content, because canvas undo cannot bring it back
 * yet (BUG-040, BUG-001). Resolves true when the board was cleared.
 */
export async function newBoard(
    confirmFn: (message: string) => Promise<boolean> = (message) =>
        useStore.getState().confirmDialog({
            title: 'Clear the whole board?',
            message,
            confirmLabel: 'Clear board',
            tone: 'danger',
        }),
): Promise<boolean> {
    const { canvas, clearBoard, pages } = useStore.getState();
    if (!canvas) return false;
    const hasContent = canvas.getObjects().length > 0 || (pages?.length ?? 0) > 1;
    if (
        hasContent &&
        !(await confirmFn('This deletes every page, all objects and the autosaved copy.'))
    ) {
        return false;
    }
    clearBoard();
    platform().files.forget(); // the next Save asks where (desktop)
    return true;
}

/** "Open board": the platform's picker (a file input, or the desktop's Open dialog), then the import. */
export async function openBoardFile(): Promise<void> {
    if (typeof document === 'undefined') return;
    const picked = await platform().files.open(OPEN_ACCEPT);
    const canvas = useStore.getState().canvas;
    if (!picked || !canvas) return;
    await importFile(canvas, new File([picked.bytes], picked.name));
}

/** "Save as": always asks where (desktop); a download in the browser. */
export function saveBoardAsFile(): void {
    const json = useStore.getState().exportProject?.();
    if (json) void saveProjectFile(json, { saveAs: true });
}

/** "Save board": downloads the current board as a .fateboard file. */
export function saveBoardFile(): void {
    useStore.getState().saveBoard();
}
