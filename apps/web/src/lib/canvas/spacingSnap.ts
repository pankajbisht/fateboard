/**
 * Equal-spacing snap (Figma's smart spacing): a moving object stops where its gap to the neighbours in the same row or
 * column equals another gap there, or halfway between two of them. Pure; scene (page) coordinates.
 */
import type { TBBox } from 'fabric';
import type { Axis, Box, Guide } from './snapLines';

export interface SpacingSnap {
    /** How far to move the object along the axis. */
    delta: number;
    /** The equal gaps, to draw. */
    guides: Guide[];
}

interface Span {
    from: number;
    to: number;
}

/** Neighbours further than this many objects along the row add nothing but work. */
const MAX_ROW = 60;

export function spacingSnap(
    axis: Axis,
    rect: TBBox,
    boxes: readonly Box[],
    threshold: number,
): SpacingSnap | null {
    const [start, size, crossStart, crossSize] =
        axis === 'x'
            ? [rect.left, rect.width, rect.top, rect.height]
            : [rect.top, rect.height, rect.left, rect.width];
    const crossEnd = crossStart + crossSize;

    const row: Span[] = [];
    for (const b of boxes) {
        const [from, to, c1, c2] =
            axis === 'x' ? [b.left, b.right, b.top, b.bottom] : [b.top, b.bottom, b.left, b.right];
        if (c1 < crossEnd && c2 > crossStart) row.push({ from, to });
    }
    if (row.length < 2) return null;
    const middle = start + size / 2;
    const away = (s: Span) => Math.abs((s.from + s.to) / 2 - middle);
    const near = row
        .sort((a, b) => away(a) - away(b))
        .slice(0, MAX_ROW)
        .sort((a, b) => a.from - b.from);

    let best: { to: number; gaps: Span[] } | null = null;
    const offer = (to: number, gaps: Span[]) => {
        const off = Math.abs(to - start);
        if (off <= threshold && (!best || off < Math.abs(best.to - start))) best = { to, gaps };
    };
    for (let i = 0; i + 1 < near.length; i++) {
        const [a, b] = [near[i], near[i + 1]];
        const gap = b.from - a.to;
        if (gap <= 0) continue;
        const free = gap - size;
        if (free > 0) {
            const to = a.to + free / 2; // halfway between two neighbours
            offer(to, [
                { from: a.to, to },
                { from: to + size, to: b.from },
            ]);
        }
        const between = { from: a.to, to: b.from };
        offer(b.to + gap, [between, { from: b.to, to: b.to + gap }]); // the row goes on
        offer(a.from - gap - size, [{ from: a.from - gap, to: a.from }, between]);
    }
    if (!best) return null;
    const { to, gaps } = best as { to: number; gaps: Span[] };
    const pos = crossStart + crossSize / 2;
    return {
        delta: to - start,
        guides: gaps.map((g) => ({ axis, pos, from: g.from, to: g.to, kind: 'gap' })),
    };
}
