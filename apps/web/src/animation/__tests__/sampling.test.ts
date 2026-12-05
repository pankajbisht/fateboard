// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { easeKeyframe, EASING_NAMES } from '../curves';
import { sampleTrack, steppedTracks, usedProps, viewTracks } from '../sampling';
import { NUM_PROPS, type EasingName, type Keyframe, type NumProp, type Track } from '../types';

const REST = { left: 0, top: 0, scaleX: 1, scaleY: 1, angle: 0, skewX: 0, skewY: 0, opacity: 1 };
let n = 0;
const kf = (time: number, props: Keyframe['props'], easing: EasingName = 'linear'): Keyframe => ({
    id: `k${n++}`,
    time,
    props,
    easing,
});
const track = (keyframes: Keyframe[], extra: Partial<Track> = {}): Track => ({
    objectId: 'o',
    label: 'O',
    rest: REST,
    keyframes,
    ...extra,
});
const left = (tr: Track, t: number) => sampleTrack(tr, t).left as number;

/** The sampler before 2026-12-04 (numbers only): one filter per prop per call, a linear walk. */
function referenceSample(tr: Track, t: number): Record<string, number> {
    const out: Record<string, number> = {};
    for (const prop of NUM_PROPS) {
        const pts = tr.keyframes.filter((k) => k.props[prop] !== undefined);
        if (!pts.length) continue;
        if (t <= pts[0].time) {
            out[prop] = pts[0].props[prop]!;
            continue;
        }
        const last = pts[pts.length - 1];
        if (t >= last.time) {
            out[prop] = last.props[prop]!;
            continue;
        }
        let i = 0;
        while (i < pts.length - 2 && t >= pts[i + 1].time) i++;
        const a = pts[i];
        const b = pts[i + 1];
        const e = easeKeyframe(a, (t - a.time) / (b.time - a.time));
        out[prop] = a.props[prop]! + (b.props[prop]! - a.props[prop]!) * e;
    }
    return out;
}

/** Deterministic pseudo-random numbers (no flaky seeds). */
function rng(seed: number) {
    let s = seed;
    return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

describe('sampleTrack', () => {
    it('matches the previous sampler for every named easing on random tracks', () => {
        const r = rng(7);
        const easings = EASING_NAMES.filter((e) => e !== 'auto');
        for (let run = 0; run < 40; run++) {
            const keys: Keyframe[] = [];
            let time = 0;
            for (let i = 0; i < 2 + Math.floor(r() * 6); i++) {
                time += 50 + Math.floor(r() * 900);
                const props: Partial<Record<NumProp, number>> = {};
                for (const p of NUM_PROPS) if (r() < 0.5) props[p] = Math.round(r() * 400 - 200);
                keys.push(kf(time, props, easings[Math.floor(r() * easings.length)]));
            }
            const tr = track(keys);
            for (let t = -100; t <= time + 100; t += 37) {
                const got = sampleTrack(tr, t);
                const want = referenceSample(tr, t);
                expect(Object.keys(got).sort()).toEqual(Object.keys(want).sort());
                for (const p of Object.keys(want))
                    expect(got[p as NumProp]).toBeCloseTo(want[p], 9);
            }
        }
    });

    it('auto between two keys is the smoothstep curve', () => {
        const tr = track([kf(0, { left: 0 }, 'auto'), kf(1000, { left: 100 })]);
        expect(left(tr, 250)).toBeCloseTo(100 * (0.0625 * (3 - 0.5)), 9);
        expect(left(tr, 500)).toBeCloseTo(50, 9);
    });

    it('auto flows through a middle key: same speed on both sides, never stops there', () => {
        const tr = track([
            kf(0, { left: 0 }, 'auto'),
            kf(1000, { left: 50 }, 'auto'),
            kf(2000, { left: 100 }),
        ]);
        const before = (left(tr, 1000) - left(tr, 990)) / 10;
        const after = (left(tr, 1010) - left(tr, 1000)) / 10;
        expect(before).toBeGreaterThan(0.04);
        expect(after).toBeCloseTo(before, 3);
        // an ease-in-out key stops dead at the middle key
        const eased = track([
            kf(0, { left: 0 }, 'easeInOutQuad'),
            kf(1000, { left: 50 }, 'easeInOutQuad'),
            kf(2000, { left: 100 }),
        ]);
        expect(left(eased, 1001) - left(eased, 1000)).toBeLessThan(0.001);
    });

    it('auto never overshoots a key (a hold after a rise stays flat)', () => {
        const tr = track([
            kf(0, { left: 0 }, 'auto'),
            kf(400, { left: 100 }, 'auto'),
            kf(2000, { left: 100 }, 'auto'),
            kf(2300, { left: -50 }),
        ]);
        for (let t = 0; t <= 2300; t += 5) {
            const v = left(tr, t);
            expect(v).toBeLessThanOrEqual(100 + 1e-9);
            expect(v).toBeGreaterThanOrEqual(-50 - 1e-9);
            if (t >= 400 && t <= 2000) expect(v).toBeCloseTo(100, 9);
        }
    });

    it('auto only shapes numbers: each prop uses its own keys', () => {
        const tr = track([
            kf(0, { left: 0, top: 0 }, 'auto'),
            kf(1000, { top: 10 }, 'auto'),
            kf(2000, { left: 100, top: 20 }),
        ]);
        expect(left(tr, 1000)).toBeCloseTo(50, 9);
        expect(sampleTrack(tr, 1000).top).toBeCloseTo(10, 9);
    });

    it('holds the last key without a cycle', () => {
        const tr = track([kf(0, { left: 0 }), kf(1000, { left: 100 })]);
        expect(left(tr, 2500)).toBe(100);
    });

    it('loop repeats first → last key', () => {
        const tr = track([kf(1000, { left: 0 }), kf(2000, { left: 100 })], { cycle: 'loop' });
        expect(left(tr, 2250)).toBeCloseTo(25, 9);
        expect(left(tr, 3500)).toBeCloseTo(50, 9);
        expect(left(tr, 500)).toBe(0); // before the first key: unchanged
    });

    it('ping-pong plays back and forth', () => {
        const tr = track([kf(0, { left: 0 }), kf(1000, { left: 100 })], { cycle: 'pingpong' });
        expect(left(tr, 1250)).toBeCloseTo(75, 9);
        expect(left(tr, 2000)).toBeCloseTo(0, 9);
        expect(left(tr, 2250)).toBeCloseTo(25, 9);
    });

    it('offset carries each cycle on from where the last ended (walk cycles)', () => {
        const tr = track([kf(0, { left: 0, opacity: 1 }), kf(1000, { left: 100, opacity: 0.5 })], {
            cycle: 'offset',
        });
        expect(left(tr, 1500)).toBeCloseTo(150, 9);
        expect(left(tr, 2500)).toBeCloseTo(250, 9);
        // only position and rotation carry on; other props loop
        expect(sampleTrack(tr, 2500).opacity).toBeCloseTo(0.75, 9);
    });

    it('a cycle with one key (or keys at one time) just holds', () => {
        const tr = track([kf(500, { left: 40 })], { cycle: 'loop' });
        expect(left(tr, 3000)).toBe(40);
    });

    it('sees a new keyframes array (cached per array, never stale)', () => {
        const a = track([kf(0, { left: 0 }), kf(1000, { left: 100 })]);
        expect(left(a, 500)).toBeCloseTo(50, 9);
        const b = {
            ...a,
            keyframes: [a.keyframes[0], { ...a.keyframes[1], props: { left: 200 } }],
        };
        expect(left(b, 500)).toBeCloseTo(100, 9);
    });
});

describe('usedProps', () => {
    it('lists keyed props in canonical order', () => {
        const tr = track([kf(0, { opacity: 1, left: 0 }), kf(10, { angle: 5 })]);
        expect(usedProps(tr)).toEqual(['left', 'angle', 'opacity']);
    });
});

describe('stepped view (blocking)', () => {
    const tracks = {
        o: track([kf(0, { left: 0 }, 'auto'), kf(1000, { left: 100 }, 'easeOutBack')]),
    };

    it('holds every key until the next one', () => {
        const view = steppedTracks(tracks);
        expect(left(view.o, 999)).toBe(0);
        expect(left(view.o, 1000)).toBe(100);
        expect(tracks.o.keyframes[0].easing).toBe('auto'); // the data is untouched
    });

    it('is memoised per tracks object; viewTracks passes tracks through when off', () => {
        expect(steppedTracks(tracks)).toBe(steppedTracks(tracks));
        expect(viewTracks({ tracks, steppedPreview: false })).toBe(tracks);
        expect(viewTracks({ tracks })).toBe(tracks);
        expect(viewTracks({ tracks, steppedPreview: true })).toBe(steppedTracks(tracks));
    });
});
