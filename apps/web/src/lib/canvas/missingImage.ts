import { FabricImage, util, type Abortable } from 'fabric';

/**
 * An image that cannot load (offline, a site address opened on another host, a deleted file) used to vanish: Fabric's
 * `enlivenObjects` settles every object and drops the failed ones, so the next autosave saved the page without it
 * (BUG-159). With this installed, a failed image loads as a grey placeholder of the same size and place that saves
 * exactly what it was loaded from (its `src`, filters and crop), so the picture comes back once it can load again.
 * Every load path (page open, undo, paste, clips) goes through `FabricImage.fromObject`, so this covers them all.
 */

const INSTALLED = Symbol.for('fateboard.missingImage');
type Serialized = Record<string, unknown> & { src?: unknown; width?: unknown; height?: unknown };

/** The source of an image shown as a placeholder (it could not load), else undefined. */
export const missingSourceOf = (o: unknown): string | undefined =>
    (o as { missingSrc?: string } | null)?.missingSrc;

const side = (v: unknown) =>
    Math.max(1, Math.min(4096, Math.round(typeof v === 'number' && v > 0 ? v : 100)));

/** A grey box with a crossed frame, the size the image had. */
function placeholderElement(width: number, height: number): HTMLCanvasElement {
    const el = util.createCanvasElement();
    el.width = width;
    el.height = height;
    try {
        const ctx = el.getContext('2d');
        if (!ctx) return el;
        ctx.fillStyle = '#e5e7eb';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = '#9ca3af';
        ctx.lineWidth = Math.max(1, Math.min(width, height) / 100);
        ctx.beginPath();
        for (const [x0, y0, x1, y1] of [
            [0, 0, width, 0],
            [width, 0, width, height],
            [width, height, 0, height],
            [0, height, 0, 0],
            [0, 0, width, height],
            [width, 0, 0, height],
        ]) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
        }
        ctx.stroke();
    } catch {
        // the drawing is only a hint: a context that cannot draw still keeps the image on the page
    }
    return el;
}

/** The placeholder for a serialized image that failed to load; it serializes back to `object` (moved, if moved). */
export function missingImage(object: Serialized): FabricImage {
    // `type` is the class (the placeholder is one too); the crop is kept for the save, not applied to the grey box
    const { src, filters, resizeFilter, crossOrigin, type: _type, cropX, cropY, ...props } = object;
    const img = new FabricImage(
        placeholderElement(side(object.width), side(object.height)),
        props as ConstructorParameters<typeof FabricImage>[1],
    );
    const source = typeof src === 'string' ? src : '';
    const noFilters = img.filters;
    img.set({ missingSrc: source } as Partial<FabricImage>);
    // what it was loaded from, not the grey box (clip posters and the save read this)
    img.getSrc = () => source;
    const toObject = img.toObject.bind(img);
    img.toObject = ((include?: string[]) => {
        const out = toObject(include as never) as Record<string, unknown>;
        // the saved filters and crop come back unless they were changed on the placeholder
        const filtersKept = img.filters === noFilters && noFilters.length === 0;
        const cropKept = !img.cropX && !img.cropY;
        return {
            ...out,
            src: source,
            ...(filtersKept ? { filters: filters ?? [] } : {}),
            ...(cropKept ? { cropX: cropX ?? 0, cropY: cropY ?? 0 } : {}),
            ...(resizeFilter !== undefined ? { resizeFilter } : {}),
            ...(crossOrigin !== undefined ? { crossOrigin } : {}),
        };
    }) as FabricImage['toObject'];
    return img;
}

/** Patches `FabricImage.fromObject` once (idempotent): a failed load gives the placeholder, an abort still aborts. */
export function installMissingImages(): void {
    const klass = FabricImage as unknown as Record<symbol, boolean> & {
        fromObject: (o: Serialized, options?: Abortable) => Promise<FabricImage>;
    };
    if (klass[INSTALLED]) return;
    klass[INSTALLED] = true;
    const fromObject = klass.fromObject.bind(FabricImage);
    klass.fromObject = async (object, options) => {
        try {
            return await fromObject(object, options);
        } catch (err) {
            if (options?.signal?.aborted) throw err;
            console.warn('[image] could not load, kept as a placeholder:', object?.src, err);
            return missingImage(object);
        }
    };
}
