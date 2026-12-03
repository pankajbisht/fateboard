/** What opening a PDF or PSD needs from the board: new pages of the file's own size, made of pictures. */
import { useStore } from '@/store';
import { MAX_IMAGE_SIDE } from './downscaleImage';

export type ObjectJson = Record<string, unknown>;

/** A problem to tell the person about, in words meant for them. */
export class ImportProblem extends Error {}

/** Files come from anywhere: their names go into dialogs, so they are kept short. */
export const shortName = (name: string) => (name.length > 80 ? `${name.slice(0, 77)}…` : name);

/** An offscreen sheet; `k` is how much smaller than w × h it is (photos are capped, docs/PERFORMANCE_AUDIT.md P1). */
export function cappedSheet(w: number, h: number) {
    const k = Math.min(1, MAX_IMAGE_SIDE / Math.max(w, h, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas to draw on.');
    ctx.imageSmoothingQuality = 'high';
    return { canvas, ctx, k };
}

/** A picture of `src` that covers (left, top, w, h) of the page. */
export const pictureJson = (
    canvas: HTMLCanvasElement,
    type: 'image/png' | 'image/jpeg',
    place: { left: number; top: number; w: number; h: number },
    more: ObjectJson = {},
): ObjectJson => ({
    type: 'Image',
    ...{ originX: 'left', originY: 'top', left: place.left, top: place.top },
    ...{ width: canvas.width, height: canvas.height, strokeWidth: 0, cropX: 0, cropY: 0 },
    scaleX: place.w / canvas.width,
    scaleY: place.h / canvas.height,
    src: canvas.toDataURL(type, 0.92),
    ...more,
});

/** A new page after the open one, shown; null when it could not be added. */
export function addImportedPage(p: {
    name: string;
    width: number;
    height: number;
    objects: ObjectJson[];
    docLayers?: unknown[];
}): Promise<string | null> {
    return useStore.getState().addPage(undefined, {
        name: p.name.slice(0, 80) || 'Imported page',
        canvasJSON: {
            objects: p.objects,
            background: '#ffffff',
            ...(p.docLayers ? { docLayers: p.docLayers } : {}),
        },
        preset: {
            id: 'custom',
            label: 'Custom',
            category: 'Custom',
            width: Math.round(p.width),
            height: Math.round(p.height),
            icon: 'sliders',
        },
    });
}

/** Lets the browser draw (and a toast appear) between heavy steps. */
export const breathe = () => new Promise<void>((r) => setTimeout(r));

/** Runs an import with the same checks and messages for every kind of file. */
export async function withImport(kind: string, file: File, run: () => Promise<string | null>) {
    const { boardMode, alertDialog, showToast } = useStore.getState();
    const title = `Can't open ${kind}`;
    if (boardMode === 'whiteboard') {
        void alertDialog({
            title,
            message: `${kind} files open as pages. Switch the board to Design mode first.`,
        });
        return;
    }
    showToast?.({ message: `Opening ${shortName(file.name)}…` });
    try {
        const done = await run();
        if (done) useStore.getState().showToast?.({ message: done });
    } catch (err) {
        console.error(`[import] ${kind} failed`, err);
        void alertDialog({
            title,
            message:
                err instanceof ImportProblem
                    ? err.message
                    : `"${shortName(file.name)}" is damaged or not a ${kind} file this app can read.`,
        });
    }
}
