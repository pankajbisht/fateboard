import {
    NAMED_BEZIER,
    sampleTrack,
    type Bezier,
    type Keyframe,
    type NumProp,
    type Track,
} from '@/animation/engine';

/**
 * The graph editor's maths (pure): one prop's value over time in a box, the bezier handles of a segment's curve
 * and the curve a dragged handle makes. Time frames the track's keys; values fit the keys and the curve.
 */

export interface GraphBox {
    w: number;
    h: number;
    t0: number;
    t1: number;
    v0: number;
    v1: number;
}
export const GRAPH_PAD = 14;

const span = (a: number, b: number) => (b - a === 0 ? 1 : b - a);
export const toX = (b: GraphBox, t: number) =>
    GRAPH_PAD + ((t - b.t0) / span(b.t0, b.t1)) * (b.w - 2 * GRAPH_PAD);
export const toY = (b: GraphBox, v: number) =>
    b.h - GRAPH_PAD - ((v - b.v0) / span(b.v0, b.v1)) * (b.h - 2 * GRAPH_PAD);
export const fromX = (b: GraphBox, x: number) =>
    b.t0 + ((x - GRAPH_PAD) / Math.max(1, b.w - 2 * GRAPH_PAD)) * (b.t1 - b.t0);
export const fromY = (b: GraphBox, y: number) =>
    b.v0 + ((b.h - GRAPH_PAD - y) / Math.max(1, b.h - 2 * GRAPH_PAD)) * (b.v1 - b.v0);

/** Keys that set `prop`, by time. */
export const propKeys = (track: Track, prop: NumProp) =>
    track.keyframes.filter((k) => typeof k.props[prop] === 'number');

const valueOf = (k: Keyframe, prop: NumProp) => k.props[prop] as number;

/** Times sampled for the drawn curve: a frame apart, at most `max` points. */
function sampleTimes(t0: number, t1: number, fps: number, max = 600): number[] {
    const step = Math.max(1000 / fps, (t1 - t0) / max);
    const out: number[] = [];
    for (let t = t0; t < t1; t += step) out.push(t);
    out.push(t1);
    return out;
}

/** The box for one prop: the track's keys in time, values padded around the keys and the curve between them. */
export function graphBox(
    track: Track,
    prop: NumProp,
    duration: number,
    fps: number,
    w: number,
    h: number,
): GraphBox {
    const values = sampleTimes(0, duration, fps, 200).map((t) => sampleTrack(track, t)[prop]);
    const nums = [...values, ...propKeys(track, prop).map((k) => valueOf(k, prop))].filter(
        (v): v is number => typeof v === 'number',
    );
    let v0 = Math.min(...nums);
    let v1 = Math.max(...nums);
    if (!Number.isFinite(v0)) [v0, v1] = [0, 1];
    const pad = (v1 - v0) * 0.1 || Math.max(1, Math.abs(v0) * 0.1);
    // frame the keys (a short move on a long timeline stays readable), at least half a second
    const times = track.keyframes.map((k) => k.time);
    const first = Math.min(...times, duration);
    const last = Math.max(...times, 0);
    const tpad = Math.max(250, (last - first) * 0.1);
    const t0 = Math.max(0, first - tpad);
    return {
        w,
        h,
        t0,
        t1: Math.max(t0 + 500, Math.min(duration, last + tpad)),
        v0: v0 - pad,
        v1: v1 + pad,
    };
}

/** SVG polyline points of the prop's curve: a point every 2 CSS px (at most 600). */
export function curvePoints(track: Track, prop: NumProp, b: GraphBox): string {
    const n = Math.max(2, Math.min(600, Math.round(b.w / 2)));
    const out: string[] = [];
    for (let i = 0; i <= n; i++) {
        const t = b.t0 + ((b.t1 - b.t0) * i) / n;
        const v = sampleTrack(track, t)[prop];
        if (typeof v === 'number') out.push(`${toX(b, t).toFixed(1)},${toY(b, v).toFixed(1)}`);
    }
    return out.join(' ');
}

/** The cubic-bezier a segment plays with for `prop`, or null (hold, auto, spring…: no handles to drag). */
export function segmentBezier(a: Keyframe, prop: NumProp): Bezier | null {
    const curve = a.curves?.[prop] ?? a;
    return curve.bezier ?? NAMED_BEZIER[curve.easing] ?? null;
}

/** Handle positions (time, value) of the segment a → b for `prop`. */
export function handlePoints(a: Keyframe, b: Keyframe, prop: NumProp, bz: Bezier) {
    const dt = b.time - a.time;
    const av = valueOf(a, prop);
    const dv = valueOf(b, prop) - av;
    return {
        out: [a.time + bz[0] * dt, av + bz[1] * dv] as const,
        in: [a.time + bz[2] * dt, av + bz[3] * dv] as const,
    };
}

/**
 * The segment's new bezier when one handle is dragged to (t, v). x stays in 0 … 1 (time runs forward); y may
 * leave 0 … 1 (overshoot). Null when both keys hold the same value (a flat segment has no shape to drag).
 */
export function bezierFromHandle(
    a: Keyframe,
    b: Keyframe,
    prop: NumProp,
    bz: Bezier,
    which: 'out' | 'in',
    t: number,
    v: number,
): Bezier | null {
    const dt = b.time - a.time;
    const av = valueOf(a, prop);
    const dv = valueOf(b, prop) - av;
    if (!(dt > 0) || dv === 0) return null;
    const x = Math.min(1, Math.max(0, (t - a.time) / dt));
    const y = Math.round(((v - av) / dv) * 1000) / 1000;
    const r = (n: number) => Math.round(n * 1000) / 1000;
    return which === 'out' ? [r(x), y, bz[2], bz[3]] : [bz[0], bz[1], r(x), y];
}
