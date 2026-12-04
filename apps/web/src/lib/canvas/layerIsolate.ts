import type { FabricObject } from 'fabric';

/**
 * Layers v2 (2026-12-01): a layer with a mask or with alpha-locked strokes is drawn alone into a buffer first, then
 * onto the page. Mask strokes (`layerMask`) hide the layer where they are painted; strokes with their own
 * blending (`globalCompositeOperation`, e.g. `source-atop` from Lock transparency) blend with the layer only, not
 * with the layers under it. Used by the layer compositor.
 */
type Ctx = CanvasRenderingContext2D;
type Obj = FabricObject & { layerMask?: boolean };
type Buffer = { el: HTMLCanvasElement; ctx: Ctx };

/** Does this object need its layer drawn alone? */
export const isolates = (o: FabricObject) =>
    !!(o as Obj).layerMask ||
    (!!o.globalCompositeOperation && o.globalCompositeOperation !== 'source-over');

function blit(ctx: Ctx, el: CanvasImageSource, alpha: number, mode: GlobalCompositeOperation) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = mode;
    ctx.drawImage(el, 0, 0);
    ctx.restore();
}

/** Draws `list` (one layer's objects) through buffers from `take` / `give`; `tint` shows the mask in red. */
export function drawIsolated(
    target: Ctx,
    list: readonly FabricObject[],
    o: { take: (like: Ctx) => Buffer; give: (el: HTMLCanvasElement) => void; tint: boolean },
): void {
    const own = o.take(target);
    const masks: FabricObject[] = [];
    for (const obj of list) {
        if ((obj as Obj).layerMask) masks.push(obj);
        else obj.render(own.ctx);
    }
    if (masks.length) {
        const m = o.take(target);
        for (const obj of masks) obj.render(m.ctx);
        blit(own.ctx, m.el, 1, 'destination-out'); // painted mask hides the layer
        if (o.tint) {
            m.ctx.save();
            m.ctx.setTransform(1, 0, 0, 1, 0, 0);
            m.ctx.globalCompositeOperation = 'source-in';
            m.ctx.fillStyle = 'rgb(230, 40, 60)';
            m.ctx.fillRect(0, 0, m.el.width, m.el.height);
            m.ctx.restore();
            blit(own.ctx, m.el, 0.35, 'source-over');
        }
        o.give(m.el);
    }
    blit(target, own.el, 1, 'source-over');
    o.give(own.el);
}

/** Deletes a layer's mask strokes and records one undo step. How many were removed. */
export function clearMask(
    p: {
        canvas?: {
            getObjects: () => FabricObject[];
            remove: (...o: FabricObject[]) => unknown;
            requestRenderAll: () => void;
        } | null;
        saveState?: () => void;
    },
    layerId: string,
): number {
    const c = p.canvas;
    const mask = (c?.getObjects() ?? []).filter(
        (o) => (o as Obj).layerMask && (o as Obj & { layerId?: string }).layerId === layerId,
    );
    if (!c || !mask.length) return 0;
    c.remove(...mask);
    c.requestRenderAll();
    p.saveState?.();
    return mask.length;
}
