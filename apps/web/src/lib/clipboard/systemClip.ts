/**
 * The computer's clipboard next to the app's own (`clipboard`, layers slice). A copy on the board also writes a small
 * HTML mark to the system clipboard; a later Ctrl+V can then tell which copy is newer: the mark is still there = the
 * board's objects, gone = something was copied outside since (a screenshot, a picture from a web page).
 */
const MARK = 'data-fateboard-copy';

/** Whether the last copy on the board reached the system clipboard (null = no copy yet). */
let marked: boolean | null = null;

/** Call on every copy on the board. Never throws; a refused write only means the board's copy wins a paste. */
export async function markBoardCopy(): Promise<void> {
    marked = false;
    try {
        if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return;
        const html = new Blob([`<span ${MARK}></span>`], { type: 'text/html' });
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': html })]);
        marked = true;
    } catch {
        // no permission or no focus: `marked` stays false
    }
}

/** True when the board's own copy is the newest thing copied, so a paste must use it. */
export function boardCopyIsNewest(data: Pick<DataTransfer, 'getData'> | null): boolean {
    if (marked === null) return false;
    return !marked || !!data?.getData('text/html').includes(MARK);
}

const PICTURE = /\.(png|jpe?g|webp|svg)$/i;
const TYPE_EXT: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
};

/** The pictures in a paste, each with a name the importer can read (some browsers paste nameless files). */
export function pastedPictures(data: Pick<DataTransfer, 'files'> | null): File[] {
    return Array.from(data?.files ?? []).flatMap((file) => {
        if (PICTURE.test(file.name)) return [file];
        const ext = TYPE_EXT[file.type];
        return ext ? [new File([file], `Pasted image.${ext}`, { type: file.type })] : [];
    });
}

/** Test seam: forget the last copy. */
export const resetBoardCopyMark = () => {
    marked = null;
};
