/**
 * Auto layout (Figma): a group that keeps its parts in a row or column with even gaps and a background that fits them.
 * Saved on the group as `autoLayout`, the background part as `layoutFrame` (both in CUSTOM_PROPS). Applied again after
 * every recorded change of the group or a part (`syncAutoLayout`). The order is the stacking order: a part that grows
 * never jumps past the next one. Dragging a part past another one changes it (`orderAsSeen`).
 */
import { Group, Point, type FabricObject } from 'fabric';

export interface AutoLayout {
    dir: 'row' | 'column';
    gap: number;
    /** Space between the parts and the edge of the background. */
    pad: number;
    /** Across the direction. */
    align: 'start' | 'center' | 'end';
}
export const DEFAULT_AUTO_LAYOUT: AutoLayout = { dir: 'row', gap: 16, pad: 16, align: 'center' };
export const MAX_GAP = 400;

export type LayoutPart = FabricObject & { layoutFrame?: boolean };
type LayoutGroup = Group & { autoLayout?: unknown };

const clamp = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_GAP, Math.max(0, v)) : fallback;

/** The group's settings, checked (they come from files); null = it has none. */
export function autoLayoutOf(o: unknown): AutoLayout | null {
    const raw = (o as LayoutGroup | null)?.autoLayout as Partial<AutoLayout> | null | undefined;
    if (!raw || typeof raw !== 'object') return null;
    return {
        dir: raw.dir === 'column' ? 'column' : 'row',
        gap: clamp(raw.gap, DEFAULT_AUTO_LAYOUT.gap),
        pad: clamp(raw.pad, DEFAULT_AUTO_LAYOUT.pad),
        align: raw.align === 'start' || raw.align === 'end' ? raw.align : 'center',
    };
}

type Size = { w: number; h: number };
/** Top left corners of the parts and the size of the whole, from (0, 0). */
export function placeParts(sizes: Size[], a: AutoLayout): { at: [number, number][]; size: Size } {
    const row = a.dir === 'row';
    const across = Math.max(0, ...sizes.map((s) => (row ? s.h : s.w)));
    let along = a.pad;
    const at = sizes.map((s): [number, number] => {
        const free = across - (row ? s.h : s.w);
        const side = a.pad + (a.align === 'start' ? 0 : a.align === 'end' ? free : free / 2);
        const spot: [number, number] = row ? [along, side] : [side, along];
        along += (row ? s.w : s.h) + a.gap;
        return spot;
    });
    const length = along - (sizes.length ? a.gap : 0) + a.pad;
    const width = across + 2 * a.pad;
    return { at, size: row ? { w: length, h: width } : { w: width, h: length } };
}

/** A part's box in its group's own plane (turned parts: the box around them). */
function boxOf(part: FabricObject) {
    const m = part.calcOwnMatrix();
    const stroke = part.strokeUniform ? 0 : part.strokeWidth || 0;
    const [w, h] = [part.width + stroke, part.height + stroke];
    const extra = part.strokeUniform ? part.strokeWidth || 0 : 0;
    const bw = Math.abs(m[0] * w) + Math.abs(m[2] * h) + extra;
    const bh = Math.abs(m[1] * w) + Math.abs(m[3] * h) + extra;
    return { x: m[4] - bw / 2, y: m[5] - bh / 2, w: bw, h: bh };
}

const off = (a: number, b: number) => Math.abs(a - b) > 0.05;

/** Makes the order the one the parts are seen in: when auto layout starts, and after a part was dragged. */
export function orderAsSeen(group: FabricObject): void {
    const a = autoLayoutOf(group);
    if (!a || !(group instanceof Group)) return;
    const middle = (p: FabricObject) => p.getRelativeCenterPoint()[a.dir === 'row' ? 'x' : 'y'];
    const parts = group.getObjects() as LayoutPart[];
    const frame = parts.filter((p) => p.layoutFrame); // always at the bottom
    const items = parts.filter((p) => !p.layoutFrame).sort((p, q) => middle(p) - middle(q));
    [...frame, ...items].forEach((p, i) => group.moveObjectTo(p, i));
}

/** Puts the parts in place; true when something moved. The top left corner stays where it is. */
export function applyAutoLayout(group: FabricObject): boolean {
    const settings = autoLayoutOf(group);
    if (!settings || !(group instanceof Group)) return false;
    const parts = group.getObjects() as LayoutPart[];
    const frame = parts.find((p) => p.layoutFrame);
    const a = frame ? settings : { ...settings, pad: 0 };
    const items = parts
        .filter((p) => p !== frame && p.visible)
        .map((part) => ({ part, box: boxOf(part) }));
    if (!items.length) return false;
    const { at, size } = placeParts(
        items.map((i) => i.box),
        a,
    );
    const frameBox = frame && boxOf(frame);
    const left = frameBox ? frameBox.x : Math.min(...items.map((i) => i.box.x));
    const top = frameBox ? frameBox.y : Math.min(...items.map((i) => i.box.y));

    let moved = false;
    items.forEach(({ part, box }, i) => {
        const [x, y] = [left + at[i]![0], top + at[i]![1]];
        if (!off(x, box.x) && !off(y, box.y)) return;
        moved = true;
        part.setPositionByOrigin(new Point(x + box.w / 2, y + box.h / 2), 'center', 'center');
    });
    if (frame && frameBox && (off(frameBox.w, size.w) || off(frameBox.h, size.h))) {
        moved = true;
        const stroke = frame.strokeWidth || 0;
        frame.set({
            scaleX: 1,
            scaleY: 1,
            width: Math.max(1, size.w - stroke),
            height: Math.max(1, size.h - stroke),
            dirty: true,
        });
        frame.setPositionByOrigin(
            new Point(left + size.w / 2, top + size.h / 2),
            'center',
            'center',
        );
    }
    if (!moved) return false;
    group.triggerLayout();
    group.set('dirty', true);
    group.setCoords();
    for (const part of parts) part.setCoords(); // the layout moved the group's middle: after it
    return true;
}
