import { describe, expect, it } from 'vitest';
import { createAnimationSlice } from '../createAnimationSlice';
import { createCurvesSlice } from '../createCurvesSlice';
import { createHarness } from '@/test/sliceHarness';
import { createFakeCanvas } from '@/test/fakeCanvas';

/* eslint-disable @typescript-eslint/no-explicit-any */

function obj() {
    return {
        type: 'rect',
        left: 0,
        top: 0,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        skewX: 0,
        skewY: 0,
        opacity: 1,
        width: 10,
        height: 10,
        originX: 'left',
        originY: 'top',
        set(k: any, v?: any) {
            if (typeof k === 'string') (this as any)[k] = v;
            else Object.assign(this, k);
            return this;
        },
        setCoords() {},
    };
}

/** One rect: (0,0) @ 0 → (100,0) @ 1000 → (200,100) @ 2000, linear. */
function setup() {
    const o: any = obj();
    const canvas: any = createFakeCanvas([o]);
    canvas.setActiveObject(o);
    const h = createHarness([createCurvesSlice as never, createAnimationSlice as never], {
        canvas,
    });
    h.get().addKeyframe(0);
    o.left = 100;
    h.get().addKeyframe(1000);
    o.left = 200;
    o.top = 100;
    h.get().addKeyframe(2000);
    for (const k of (Object.values(h.get().tracks)[0] as any).keyframes) k.easing = 'linear';
    h.get().seek(0);
    return { o, h, id: o.animId as string };
}
const tr = (h: any, id: string) => h.get().tracks[id];
const key = (h: any, id: string, i: number) => tr(h, id).keyframes[i];

describe('createCurvesSlice', () => {
    it('setKeyCurve gives one prop its own curve; null removes it; a drag is one undo step', () => {
        const { h, id, o } = setup();
        const k0 = key(h, id, 0).id;
        h.get().setKeyCurve(id, k0, 'left', { easing: 'hold' }, 'drag');
        h.get().setKeyCurve(
            id,
            k0,
            'left',
            { easing: 'easeInQuad', bezier: [0.5, 0, 1, 1] },
            'drag',
        );
        expect(key(h, id, 0).curves).toEqual({
            left: { easing: 'easeInQuad', bezier: [0.5, 0, 1, 1] },
        });
        h.get().setKeyCurve(id, k0, 'left', { easing: 'hold' });
        h.get().seek(500);
        expect(o.left).toBe(0); // shown at once
        h.get().setKeyCurve(id, k0, 'left', null);
        expect('curves' in key(h, id, 0)).toBe(false);
        h.get().animUndo(); // the reset
        h.get().animUndo(); // the hold
        expect(key(h, id, 0).curves.left.easing).toBe('easeInQuad');
        h.get().animUndo(); // the whole drag at once
        expect(key(h, id, 0).curves).toBeUndefined();
    });

    it('setKeyPathHandles curves the path and keeps only valid handles', () => {
        const { h, id, o } = setup();
        const k0 = key(h, id, 0).id;
        h.get().setKeyPathHandles(id, k0, { out: [0, -60], in: [Number.NaN, 1] as any });
        expect(key(h, id, 0).path).toEqual({ out: [0, -60] });
        h.get().seek(500);
        expect(o.top).toBeLessThan(-10); // bulges up instead of staying on y = 0
        h.get().setKeyPathHandles(id, k0, null);
        expect('path' in key(h, id, 0)).toBe(false);
    });

    it('smooth and straighten a whole path; orient turns the object', () => {
        const { h, id, o } = setup();
        h.get().smoothMotionPath(id);
        expect(key(h, id, 1).path.out[0]).toBeCloseTo(200 / 6, 9);
        h.get().straightenMotionPath(id);
        expect(tr(h, id).keyframes.some((k: any) => k.path)).toBe(false);
        h.get().setTrackOrient(id, true);
        expect(tr(h, id).orient).toBe(true);
        h.get().seek(1500);
        expect(o.angle).toBeCloseTo(45, 6);
        h.get().setTrackOrient(id, false);
        expect('orient' in tr(h, id)).toBe(false);
        expect(o.angle).toBe(0);
    });

    it('ignores unknown tracks and keys', () => {
        const { h } = setup();
        const before = h.get().tracks;
        h.get().setKeyCurve('nope', 'x', 'left', null);
        h.get().setKeyPathHandles('nope', 'x', null);
        h.get().smoothMotionPath('nope');
        h.get().setTrackOrient('nope', true);
        expect(h.get().tracks).toBe(before);
    });
});
