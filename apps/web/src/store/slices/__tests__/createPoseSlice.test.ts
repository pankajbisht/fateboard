import { describe, expect, it } from 'vitest';
import { createAnimationSlice } from '../createAnimationSlice';
import { createPoseSlice } from '../createPoseSlice';
import { createHarness } from '@/test/sliceHarness';
import { createFakeCanvas } from '@/test/fakeCanvas';

/* eslint-disable @typescript-eslint/no-explicit-any */

function obj(props: Record<string, any> = {}) {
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
        ...props,
        set(k: any, v?: any) {
            if (typeof k === 'string') (this as any)[k] = v;
            else Object.assign(this, k);
            return this;
        },
        setCoords() {},
    };
}

/** Two rects, each keyed left 0 @ 0 ms → 100 @ 1000 ms (linear), nothing selected. */
function setup() {
    const a: any = obj();
    const b: any = obj({ top: 50 });
    const canvas: any = createFakeCanvas([a, b]);
    const h = createHarness([createPoseSlice as never, createAnimationSlice as never], { canvas });
    for (const o of [a, b]) {
        canvas.setActiveObject(o);
        h.get().addKeyframe(0);
        o.left = 100;
        h.get().addKeyframe(1000);
    }
    canvas.discardActiveObject();
    for (const tr of Object.values(h.get().tracks) as any[])
        for (const k of tr.keyframes) k.easing = 'linear';
    h.get().seek(0);
    return { canvas, a, b, h };
}
const trackOf = (h: any, o: any) => h.get().tracks[o.animId];
const times = (h: any, o: any) => trackOf(h, o).keyframes.map((k: any) => k.time);
const selectFirstKey = (h: any, o: any) =>
    h.get().selectKeyframe({ objectId: o.animId, keyframeId: trackOf(h, o).keyframes[0].id });

describe('createPoseSlice', () => {
    it('stepped preview holds keys on the board and leaves the data alone', () => {
        const { h, a } = setup();
        h.get().seek(500);
        expect(a.left).toBeCloseTo(50, 6);
        h.get().setSteppedPreview(true);
        expect(h.get().steppedPreview).toBe(true);
        expect(a.left).toBe(0);
        h.get().seek(999);
        expect(a.left).toBe(0);
        expect(trackOf(h, a).keyframes[0].easing).toBe('linear');
        h.get().setSteppedPreview(false);
        expect(a.left).toBeCloseTo(99.9, 6);
    });

    it('setKeyKind marks the selected keys, one undo step', () => {
        const { h, a, b } = setup();
        selectFirstKey(h, a);
        h.get().selectKeyframe(
            { objectId: b.animId, keyframeId: trackOf(h, b).keyframes[1].id },
            true,
        );
        h.get().setKeyKind('breakdown');
        expect(trackOf(h, a).keyframes[0].kind).toBe('breakdown');
        expect(trackOf(h, b).keyframes[1].kind).toBe('breakdown');
        h.get().animUndo();
        expect(trackOf(h, a).keyframes[0].kind).toBeUndefined();
    });

    it('keyAllAnimated keys every animated object at the playhead (live values), one undo step', () => {
        const { h, a, b } = setup();
        h.get().seek(500);
        a.left = 70; // moved by hand, auto-key off: the pose takes what you see
        expect(h.get().keyAllAnimated()).toBe(2);
        expect(times(h, a)).toEqual([0, 500, 1000]);
        expect(trackOf(h, a).keyframes[1].props).toMatchObject({ left: 70, top: 0, opacity: 1 });
        expect(trackOf(h, b).keyframes[1].props.left).toBeCloseTo(50, 6);
        h.get().animUndo();
        expect(times(h, a)).toEqual([0, 1000]);
        expect(times(h, b)).toEqual([0, 1000]);
    });

    it('keyAllAnimated skips muted tracks', () => {
        const { h, a, b } = setup();
        h.get().toggleMute(b.animId);
        h.get().seek(300);
        expect(h.get().keyAllAnimated()).toBe(1);
        expect(times(h, a)).toHaveLength(3);
        expect(times(h, b)).toHaveLength(2);
    });

    it('insertBreakdown blends the poses around the playhead; slider drags are one undo step', () => {
        const { h, a, b, canvas } = setup();
        canvas.setActiveObject(a);
        h.get().seek(300);
        expect(h.get().insertBreakdown(0.25)).toBe(1);
        expect(h.get().insertBreakdown(0.8)).toBe(1);
        const k = trackOf(h, a).keyframes[1];
        expect(k).toMatchObject({ time: 300, kind: 'breakdown' });
        expect(k.props.left).toBeCloseTo(80, 6);
        expect(a.left).toBeCloseTo(80, 6); // shown at once
        expect(times(h, b)).toEqual([0, 1000]); // only the selected object
        h.get().animUndo();
        expect(times(h, a)).toEqual([0, 1000]);
    });

    it('insertBreakdown with nothing selected works on every animated object', () => {
        const { h } = setup();
        h.get().seek(500);
        expect(h.get().insertBreakdown(0.5)).toBe(2);
        h.get().seek(1000);
        expect(h.get().insertBreakdown(0.5)).toBe(0); // no key after the end
    });

    it('retimeSelectedKeys scales the selection around the playhead', () => {
        const { h, a } = setup();
        h.get().selectAllKeyframes();
        h.get().seek(0);
        h.get().retimeSelectedKeys(2);
        expect(times(h, a)).toEqual([0, 2000]);
        expect(h.get().animDuration).toBeGreaterThanOrEqual(2000);
        expect(h.get().selectedKeyframes).toHaveLength(4);
        h.get().animUndo();
        expect(times(h, a)).toEqual([0, 1000]);
    });

    it('insertTime / removeTime shift the keys after the playhead', () => {
        const { h, a } = setup();
        h.get().setAnimDuration(1000);
        h.get().seek(500);
        h.get().insertTime(800);
        expect(times(h, a)).toEqual([0, 1800]);
        expect(h.get().animDuration).toBe(1800); // the timeline grows to keep the moved keys
        h.get().removeTime(300);
        expect(times(h, a)).toEqual([0, 1500]);
        h.get().removeTime(5000);
        expect(times(h, a)).toEqual([0]);
    });

    it('setTrackCycle sets and clears the repeat after the last key', () => {
        const { h, a } = setup();
        h.get().setTrackCycle(a.animId, 'pingpong');
        expect(trackOf(h, a).cycle).toBe('pingpong');
        h.get().seek(1500);
        expect(a.left).toBeCloseTo(50, 6);
        h.get().setTrackCycle(a.animId, null);
        expect('cycle' in trackOf(h, a)).toBe(false);
        expect(a.left).toBe(100);
    });
});
