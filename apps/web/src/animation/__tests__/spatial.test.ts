// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { sampleTrack, smoothTrackPath, steppedTracks } from '../sampling';
import { straightPath } from '../spatial';
import type { EasingName, Keyframe, Track } from '../types';

const REST = { left: 0, top: 0, scaleX: 1, scaleY: 1, angle: 10, skewX: 0, skewY: 0, opacity: 1 };
let n = 0;
const kf = (
    time: number,
    props: Keyframe['props'],
    extra: Partial<Keyframe> = {},
    easing: EasingName = 'linear',
): Keyframe => ({ id: `k${n++}`, time, props, easing, ...extra });
const track = (keyframes: Keyframe[], extra: Partial<Track> = {}): Track => ({
    objectId: 'o',
    label: 'O',
    rest: REST,
    keyframes,
    ...extra,
});
const at = (tr: Track, t: number): [number, number] => {
    const s = sampleTrack(tr, t);
    return [s.left as number, s.top as number];
};
const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** (0,0) → (100,0) bulging up: P1 = (0,-50), P2 = (100,-50). */
const arch = (easing: EasingName = 'linear') =>
    track([
        kf(0, { left: 0, top: 0 }, { path: { out: [0, -50] } }, easing),
        kf(1000, { left: 100, top: 0 }, { path: { in: [0, -50] } }),
    ]);

describe('curved motion paths', () => {
    it('without handles nothing changes (props stay independent)', () => {
        const tr = track([kf(0, { left: 0, top: 0 }), kf(1000, { left: 100, top: 40 })]);
        expect(at(tr, 250)).toEqual([25, 10]);
    });

    it('follows the bezier, exactly at the keys', () => {
        const tr = arch();
        expect(at(tr, 0)).toEqual([0, 0]);
        expect(at(tr, 1000)).toEqual([100, 0]);
        const mid = at(tr, 500); // symmetric curve: half the length is its middle, B(0.5) = (50, -37.5)
        expect(mid[0]).toBeCloseTo(50, 1);
        expect(mid[1]).toBeCloseTo(-37.5, 0);
    });

    it('moves at an even speed along the curve with linear easing (arc length, not the bezier parameter)', () => {
        const tr = arch();
        const steps: number[] = [];
        for (let t = 0; t < 1000; t += 100) steps.push(dist(at(tr, t), at(tr, t + 100)));
        expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.08);
    });

    it('auto keeps the speed through a curved middle key', () => {
        const tr = track([
            kf(0, { left: 0, top: 0 }, { path: { out: [30, -30] } }, 'auto'),
            kf(1000, { left: 100, top: 0 }, { path: { in: [-30, -20], out: [30, 20] } }, 'auto'),
            kf(2000, { left: 200, top: 0 }, { path: { in: [-30, 30] } }),
        ]);
        const before = dist(at(tr, 990), at(tr, 1000));
        const after = dist(at(tr, 1000), at(tr, 1010));
        expect(before).toBeGreaterThan(0.5);
        expect(after / before).toBeGreaterThan(0.9);
        expect(after / before).toBeLessThan(1.1);
    });

    it('per-prop curves: one prop holds while another moves', () => {
        const tr = track([
            kf(0, { left: 0, top: 0 }, { curves: { left: { easing: 'hold' } } }),
            kf(1000, { left: 100, top: 100 }),
        ]);
        expect(at(tr, 500)).toEqual([0, 50]);
    });

    it('the stepped view holds curves and paths too', () => {
        const tr = track([
            kf(
                0,
                { left: 0, top: 0 },
                { curves: { top: { easing: 'linear' } }, path: { out: [0, -50] } },
            ),
            kf(1000, { left: 100, top: 100 }, { path: { in: [0, -50] } }),
        ]);
        expect(at(steppedTracks({ o: tr }).o, 900)).toEqual([0, 0]);
    });
});

describe('orient along the path', () => {
    it('turns the object to face where it travels, on top of its own rotation', () => {
        const right = track([kf(0, { left: 0, top: 0 }), kf(1000, { left: 100, top: 0 })], {
            orient: true,
        });
        expect(sampleTrack(right, 500).angle).toBeCloseTo(10, 6); // rest angle 10 + 0°
        const down = track([kf(0, { left: 0, top: 0 }), kf(1000, { left: 0, top: 100 })], {
            orient: true,
        });
        expect(sampleTrack(down, 500).angle).toBeCloseTo(100, 6);
    });

    it('follows the curve: up at the start of the arch, down at its end', () => {
        const tr = { ...arch(), orient: true };
        expect(sampleTrack(tr, 1).angle).toBeCloseTo(10 - 90, 0);
        expect(sampleTrack(tr, 999).angle).toBeCloseTo(10 + 90, 0);
    });

    it('keeps facing the first move before it starts and the last after it ends (eased stops too)', () => {
        const tr = track(
            [kf(500, { left: 0, top: 0 }, {}, 'easeInOutCubic'), kf(1000, { left: 0, top: -100 })],
            { orient: true },
        );
        expect(sampleTrack(tr, 0).angle).toBeCloseTo(10 - 90, 6);
        expect(sampleTrack(tr, 500).angle).toBeCloseTo(10 - 90, 6);
        expect(sampleTrack(tr, 3000).angle).toBeCloseTo(10 - 90, 6);
    });

    it('adds the keyed rotation and leaves a still object alone', () => {
        const tr = track(
            [kf(0, { left: 0, top: 0, angle: 5 }), kf(1000, { left: 100, top: 0, angle: 5 })],
            {
                orient: true,
            },
        );
        expect(sampleTrack(tr, 500).angle).toBeCloseTo(5, 6);
        const still = track([kf(0, { opacity: 0 }), kf(1000, { opacity: 1 })], { orient: true });
        expect(sampleTrack(still, 500).angle).toBeUndefined();
    });
});

describe('smoothTrackPath / straightPath', () => {
    const tr = track([
        kf(0, { left: 0, top: 0 }),
        kf(1000, { left: 100, top: 0 }),
        kf(2000, { left: 200, top: 100 }, { path: { in: [1, 1] } }),
        kf(3000, { opacity: 1 }),
    ]);

    it('fits a smooth curve through the position keys (Catmull-Rom tangents)', () => {
        const out = smoothTrackPath(tr);
        const mid = out.keyframes[1].path!;
        expect(mid.out![0]).toBeCloseTo(200 / 6, 9);
        expect(mid.out![1]).toBeCloseTo(100 / 6, 9);
        expect(mid.in).toEqual([-mid.out![0], -mid.out![1]]);
        const close = (v: number[] | undefined, want: number[]) =>
            want.forEach((w, i) => expect(v![i]).toBeCloseTo(w, 9));
        close(out.keyframes[0].path!.out, [100 / 3, 0]);
        close(out.keyframes[2].path!.in, [-100 / 3, -100 / 3]);
        expect(out.keyframes[3].path).toBeUndefined(); // not a position key
    });

    it('a key that sets only left (a slide) is a position key: top comes from the track or its rest', () => {
        const slide = track([
            kf(0, { left: 0 }),
            kf(1000, { left: 100 }),
            kf(2000, { left: 200 }, { path: { in: [0, 60] } }),
        ]);
        expect(at(slide, 1500)[1]).toBeGreaterThan(5); // top was 0 (rest), the handle bends it down
        expect(at(smoothTrackPath(slide), 500)).toEqual([expect.any(Number), 0]); // a straight line stays put
    });

    it('straightPath drops every handle', () => {
        const out = straightPath(smoothTrackPath(tr));
        expect(out.keyframes.every((k) => !('path' in k))).toBe(true);
    });
});
