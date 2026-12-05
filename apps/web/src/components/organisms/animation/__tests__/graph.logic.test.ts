// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Keyframe, Track } from '@/animation/engine';
import {
    bezierFromHandle,
    curvePoints,
    fromX,
    fromY,
    graphBox,
    handlePoints,
    segmentBezier,
    toX,
    toY,
} from '../graph.logic';

const REST = { left: 0, top: 0, scaleX: 1, scaleY: 1, angle: 0, skewX: 0, skewY: 0, opacity: 1 };
const a: Keyframe = { id: 'a', time: 0, props: { left: 0 }, easing: 'easeInOutCubic' };
const b: Keyframe = { id: 'b', time: 1000, props: { left: 100 }, easing: 'linear' };
const track: Track = { objectId: 'o', label: 'O', rest: REST, keyframes: [a, b] };

describe('graph box', () => {
    const box = graphBox(track, 'left', 2000, 30, 428, 228);

    it('frames the keys in time and pads the values', () => {
        expect(box.t0).toBe(0);
        expect(box.t1).toBe(1250);
        expect(graphBox(track, 'left', 600, 30, 100, 100).t1).toBe(600); // never past the timeline
        expect(box.v0).toBeCloseTo(-10, 9);
        expect(box.v1).toBeCloseTo(110, 9);
    });

    it('maps both ways', () => {
        expect(fromX(box, toX(box, 750))).toBeCloseTo(750, 9);
        expect(fromY(box, toY(box, 42))).toBeCloseTo(42, 9);
        expect(toY(box, 110)).toBeCloseTo(14, 9); // top edge (inside the padding)
    });

    it('a flat prop still gets a box', () => {
        const flat = graphBox(
            { ...track, keyframes: [a, { ...b, props: { left: 0 } }] },
            'left',
            1000,
            30,
            100,
            100,
        );
        expect(flat.v1).toBeGreaterThan(flat.v0);
    });

    it('draws the curve as polyline points', () => {
        const pts = curvePoints(track, 'left', box).split(' ');
        expect(pts.length).toBeGreaterThan(50);
        expect(pts.at(-1)).toBe(`${toX(box, 1250).toFixed(1)},${toY(box, 100).toFixed(1)}`);
    });
});

describe('segment handles', () => {
    it('named easings and custom curves have handles; per-prop curves win; hold has none', () => {
        expect(segmentBezier(a, 'left')).toEqual([0.65, 0, 0.35, 1]);
        expect(segmentBezier({ ...a, bezier: [0.1, 0.2, 0.3, 0.4] }, 'left')).toEqual([
            0.1, 0.2, 0.3, 0.4,
        ]);
        expect(segmentBezier({ ...a, curves: { left: { easing: 'linear' } } }, 'left')).toEqual([
            0, 0, 1, 1,
        ]);
        expect(segmentBezier({ ...a, easing: 'hold' }, 'left')).toBeNull();
        expect(segmentBezier({ ...a, easing: 'auto' }, 'left')).toBeNull();
    });

    it('handles sit in the segment box; dragging one gives the curve back', () => {
        const bz = segmentBezier(a, 'left')!;
        const h = handlePoints(a, b, 'left', bz);
        expect(h.out).toEqual([650, 0]);
        expect(h.in).toEqual([350, 100]);
        expect(bezierFromHandle(a, b, 'left', bz, 'out', 200, 30)).toEqual([0.2, 0.3, 0.35, 1]);
        expect(bezierFromHandle(a, b, 'left', bz, 'in', 1500, 120)).toEqual([0.65, 0, 1, 1.2]);
        expect(
            bezierFromHandle(a, { ...b, props: { left: 0 } }, 'left', bz, 'in', 10, 1),
        ).toBeNull();
    });
});
