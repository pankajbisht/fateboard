// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { breakdownKey, kindOf, poseKey, putKey, retimeKeys, shiftKeys } from '../keyPoses';
import type { EasingName, Keyframe, Track, Tracks } from '../types';

const REST = { left: 0, top: 0, scaleX: 1, scaleY: 1, angle: 0, skewX: 0, skewY: 0, opacity: 1 };
const kf = (
    id: string,
    time: number,
    props: Keyframe['props'],
    easing: EasingName = 'linear',
    extra: Partial<Keyframe> = {},
): Keyframe => ({ id, time, props, easing, ...extra });
const track = (objectId: string, keyframes: Keyframe[]): Track => ({
    objectId,
    label: objectId,
    rest: REST,
    keyframes,
});
const times = (tr: Track) => tr.keyframes.map((k) => k.time);

describe('kindOf', () => {
    it('reads a missing kind as a key pose', () => {
        expect(kindOf(kf('a', 0, {}))).toBe('key');
        expect(kindOf(kf('a', 0, {}, 'linear', { kind: 'breakdown' }))).toBe('breakdown');
    });
});

describe('breakdownKey', () => {
    const tr = track('o', [
        kf('a', 0, { left: 0, top: 10 }, 'easeOutCubic'),
        kf('b', 1000, { left: 100, top: 30 }),
    ]);

    it('blends the poses before and after, favouring the side the bias points to', () => {
        const k = breakdownKey(tr, 300, 0.25)!;
        expect(k.time).toBe(300);
        expect(k.kind).toBe('breakdown');
        expect(k.props.left).toBeCloseTo(25, 9);
        expect(k.props.top).toBeCloseTo(15, 9);
        expect(k.easing).toBe('easeOutCubic'); // carries the curve it splits
    });

    it('moving the slider again re-blends the same key (it ignores itself)', () => {
        const first = breakdownKey(tr, 300, 0.25)!;
        const withIt = putKey(tr, first);
        const again = breakdownKey(withIt, 300, 0.75)!;
        expect(again.id).toBe(first.id);
        expect(again.props.left).toBeCloseTo(75, 9);
        expect(putKey(withIt, again).keyframes).toHaveLength(3);
    });

    it('needs a key on both sides', () => {
        expect(breakdownKey(tr, 1500, 0.5)).toBeNull();
        expect(breakdownKey(tr, 0, 0.5)).toBeNull();
    });

    it('clamps the bias to 0…1', () => {
        expect(breakdownKey(tr, 500, 4)!.props.left).toBeCloseTo(100, 9);
    });
});

describe('poseKey', () => {
    const tr = track('o', [
        kf('a', 0, { left: 0, opacity: 1 }, 'auto'),
        kf('b', 1000, { left: 100, opacity: 0 }, 'linear', { kind: 'breakdown' }),
    ]);

    it('keys the props the track animates, with the live values', () => {
        const k = poseKey(tr, 500, { ...REST, left: 42, top: 7 });
        expect(k.props).toEqual({ left: 42, opacity: 1 });
        expect(k.kind).toBe('key');
        expect(k.easing).toBe('auto'); // the curve of the segment it lands in
    });

    it('samples the track where no live object is known', () => {
        expect(poseKey(tr, 500).props.left).toBeCloseTo(50, 9);
    });

    it('a key already at that time keeps its id, curve and role', () => {
        const k = poseKey(tr, 1000, { ...REST, left: 5 });
        expect(k).toMatchObject({ id: 'b', easing: 'linear', kind: 'breakdown' });
        expect(k.props.left).toBe(5);
    });
});

describe('putKey', () => {
    it('replaces a key at the same time (±1 ms) and keeps keys sorted', () => {
        const tr = track('o', [kf('a', 0, { left: 0 }), kf('b', 1000, { left: 1 })]);
        const out = putKey(tr, kf('c', 1000.4, { left: 9 }));
        expect(out.keyframes.map((k) => k.id)).toEqual(['a', 'c']);
        expect(times(putKey(tr, kf('d', 500, {})))).toEqual([0, 500, 1000]);
    });
});

describe('retimeKeys', () => {
    const tracks: Tracks = {
        o: track('o', [kf('a', 1000, { left: 0 }), kf('b', 2000, { left: 1 }), kf('c', 2600, {})]),
        p: track('p', [kf('x', 500, { top: 0 })]),
    };

    it('scales the selected keys around the pivot', () => {
        const refs = [
            { objectId: 'o', keyframeId: 'a' },
            { objectId: 'o', keyframeId: 'b' },
        ];
        const out = retimeKeys(tracks, refs, 1000, 1.5, 10_000);
        expect(times(out.tracks.o)).toEqual([1000, 2500, 2600]);
        expect(out.tracks.p).toBe(tracks.p); // untouched tracks keep their identity
        expect(out.refs).toEqual(refs);
    });

    it('clamps to the timeline and merges keys that land on another key', () => {
        const refs = [{ objectId: 'o', keyframeId: 'b' }];
        const out = retimeKeys(tracks, refs, 1000, 1.6, 10_000);
        expect(times(out.tracks.o)).toEqual([1000, 2600]);
        expect(out.tracks.o.keyframes[1].props.left).toBe(1);
        expect(out.refs).toEqual([]); // the moved key merged into "c"
        expect(times(retimeKeys(tracks, refs, 0, 10, 3000).tracks.o)).toEqual([1000, 2600, 3000]);
    });
});

describe('shiftKeys', () => {
    const tracks: Tracks = {
        o: track('o', [kf('a', 1000, {}), kf('b', 1200, {}), kf('c', 2000, {})]),
        p: track('p', [kf('x', 500, {})]),
    };

    it('insert pushes every key after the playhead later (the key on it stays)', () => {
        const out = shiftKeys(tracks, 1000, 300);
        expect(times(out.o)).toEqual([1000, 1500, 2300]);
        expect(out.p).toBe(tracks.p);
    });

    it('remove deletes the keys in the removed span and pulls the rest in', () => {
        const out = shiftKeys(tracks, 1000, -500);
        expect(times(out.o)).toEqual([1000, 1500]);
        expect(out.o.keyframes.map((k) => k.id)).toEqual(['a', 'c']);
    });

    it('returns the same object when nothing moves', () => {
        expect(shiftKeys(tracks, 5000, 300)).toBe(tracks);
    });
});
