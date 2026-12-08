import { util, type FabricObject, type Point } from 'fabric';

type Bound = FabricObject & {
    panelId?: unknown;
    comicPanel?: unknown;
    comicPanelArea?: unknown;
    clipPath?: { points?: { x: number; y: number }[] };
};

/**
 * Fabric's hit test ignores `clipPath`, so the hidden part of content cut to a comic panel still caught clicks over
 * the neighbouring panel (BUG-278). True when `point` (scene coordinates) is on such a hidden part. The panel's
 * clip is a polygon in the object's own plane (lib/comic/panelClip); an empty cut (no points) shows nothing.
 */
export function cutAwayByPanel(obj: FabricObject, point: Point): boolean {
    const o = obj as Bound;
    if (typeof o.panelId !== 'string' || o.comicPanel || o.comicPanelArea || !o.clipPath)
        return false;
    const p = util.transformPoint(point, util.invertTransform(o.calcTransformMatrix()));
    const poly = o.clipPath.points ?? [];
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
            inside = !inside;
    }
    return !inside;
}
