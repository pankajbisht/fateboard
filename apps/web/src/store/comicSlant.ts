import { Polygon, type Canvas, type FabricObject } from 'fabric';
import { splitPolygon } from '@/lib/comic/panelLayouts';
import { framesOf } from './comicBind';
import { corners, isInPanel, reclip } from './comicClip';

/**
 * Slanted panel cuts (manga kit v2, 2026-12-01): a panel cut at an angle becomes two polygon panels (frame +
 * white area twin, like the rectangle ones). The first piece keeps the panel's id, so content cut to it stays
 * bound; everything bound to it is cut again. Called by the comic slice only.
 */
type Obj = FabricObject & Record<string, unknown>;

const newPanelId = () => `P${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A polygon frame (stroke only) and its white area twin. */
function polygonPair(
    points: { x: number; y: number }[],
    ids: { borders: string; area: string },
    border: number,
    panelId = newPanelId(),
): [FabricObject, FabricObject] {
    const area = new Polygon(points, {
        fill: '#ffffff',
        strokeWidth: 0,
        selectable: false,
        evented: false,
    });
    Object.assign(area, { layerId: ids.area, comicPanelArea: true, panelId, name: 'Panel area' });
    const frame = new Polygon(points, {
        fill: '',
        stroke: '#000000',
        strokeWidth: border,
        strokeUniform: true,
        strokeLineJoin: 'miter',
    });
    Object.assign(frame, { layerId: ids.borders, comicPanel: true, panelId, name: 'Panel' });
    return [area, frame];
}

/** Splits `frame` along a slanted cut. False when the cut would leave nothing. */
export function splitFrameSlanted(
    c: Canvas,
    frame: FabricObject,
    o: {
        dir: 'horizontal' | 'vertical';
        slant: number;
        gutter: number;
        border: number;
        ids: { borders: string; area: string };
    },
): boolean {
    const f = frame as Obj;
    const pieces = splitPolygon(
        corners(frame).map((p) => ({ x: p.x, y: p.y })),
        o.dir,
        o.gutter,
        o.slant,
    );
    if (!pieces) return false;
    const twin = (c.getObjects() as Obj[]).find((x) => x.comicPanelArea && x.panelId === f.panelId);
    const first = polygonPair(pieces[0], o.ids, o.border, f.panelId as string);
    const second = polygonPair(pieces[1], o.ids, o.border);
    c.remove(frame, ...(twin ? [twin] : []));
    c.add(...first, ...second);
    const frames = framesOf(c);
    for (const x of c.getObjects() as Obj[])
        if (isInPanel(x) && x.panelId === f.panelId) reclip(x, frames);
    c.setActiveObject(second[1]);
    c.requestRenderAll();
    return true;
}
