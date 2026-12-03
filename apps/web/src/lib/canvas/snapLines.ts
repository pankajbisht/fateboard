/**
 * Snapping maths of one axis (moved out of createNotebookSlice, 2026-12-03): which line a moving edge snaps to, and the
 * guides that show it. Pure; scene (page) coordinates.
 */
import type * as fabric from 'fabric';

export type Axis = 'x' | 'y';
/** `gap` = equal spacing (lib/canvas/spacingSnap): a distance, drawn with its length. */
export type SnapKind = 'grid' | 'object' | 'gap';

export interface AxisSnap {
    delta: number;
    line: number | null;
    kind: SnapKind | null;
}

export interface Guide {
    axis: Axis;
    pos: number; // canvas (scene) coordinate of the line
    from: number | null; // segment start along the other axis; null = full length
    to: number | null;
    kind: SnapKind;
}

export interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
    cx: number;
    cy: number;
}

export interface Reference {
    boxes: Box[];
    xs: number[]; // every vertical snap line of every other object
    ys: number[]; // every horizontal snap line of every other object
}

const MATCH_EPSILON = 1; // scene units: how close counts as "aligned" for drawing guides
export const NO_SNAP: AxisSnap = { delta: 0, line: null, kind: null };

const snapToGrid = (value: number, size: number) => Math.round(value / size) * size;

/**
 * Best snap for a set of points (e.g. left / centre / right edge).
 * Other objects win over the grid when both are equally close.
 */
export const bestSnap = (
    points: number[],
    objectLines: number[],
    gridSize: number | null,
    threshold: number,
): AxisSnap => {
    let best = NO_SNAP;
    let bestAbs = Infinity;

    for (const point of points) {
        for (const line of objectLines) {
            const delta = line - point;
            const abs = Math.abs(delta);
            if (abs <= threshold && abs < bestAbs) {
                best = { delta, line, kind: 'object' };
                bestAbs = abs;
            }
        }
    }

    if (gridSize !== null) {
        for (const point of points) {
            const line = snapToGrid(point, gridSize);
            const delta = line - point;
            const abs = Math.abs(delta);
            if (abs <= threshold && abs < bestAbs) {
                best = { delta, line, kind: 'grid' };
                bestAbs = abs;
            }
        }
    }

    return best;
};

/** Scale ratio that puts the moving edge of one axis on a snap line (null if nothing in range). */
export const edgeSnap = (
    start: number,
    length: number,
    movesStartEdge: boolean,
    objectLines: number[],
    gridSize: number | null,
    threshold: number,
): { ratio: number; snap: AxisSnap } | null => {
    if (length <= 0) return null;
    const edge = movesStartEdge ? start : start + length;
    const snap = bestSnap([edge], objectLines, gridSize, threshold);
    if (snap.kind === null) return null;

    const newLength = movesStartEdge ? length - snap.delta : length + snap.delta;
    return newLength > 0 ? { ratio: newLength / length, snap } : null;
};

/** Segment guides ("this edge lines up with that object") merged per line position. */
export const objectGuides = (
    axis: Axis,
    points: number[],
    rect: fabric.TBBox,
    boxes: Box[],
): Guide[] => {
    const merged = new Map<number, Guide>();

    for (const box of boxes) {
        const lines = axis === 'x' ? [box.left, box.cx, box.right] : [box.top, box.cy, box.bottom];
        const from = axis === 'x' ? Math.min(rect.top, box.top) : Math.min(rect.left, box.left);
        const to =
            axis === 'x'
                ? Math.max(rect.top + rect.height, box.bottom)
                : Math.max(rect.left + rect.width, box.right);

        for (const line of lines) {
            if (!points.some((p) => Math.abs(p - line) <= MATCH_EPSILON)) continue;

            const key = Math.round(line * 100);
            const existing = merged.get(key);
            if (existing) {
                existing.from = Math.min(existing.from ?? from, from);
                existing.to = Math.max(existing.to ?? to, to);
            } else {
                merged.set(key, { axis, pos: line, from, to, kind: 'object' });
            }
        }
    }

    return [...merged.values()];
};

export const axisGuides = (
    axis: Axis,
    points: number[],
    rect: fabric.TBBox,
    boxes: Box[],
    snap: AxisSnap,
): Guide[] => {
    if (snap.kind === 'grid' && snap.line !== null) {
        return [{ axis, pos: snap.line, from: null, to: null, kind: 'grid' }];
    }
    if (snap.kind === 'object') {
        const found = objectGuides(axis, points, rect, boxes);
        // no object there: a ruler guide
        return found.length || snap.line === null
            ? found
            : [{ axis, pos: snap.line, from: null, to: null, kind: 'object' }];
    }
    return [];
};
