import { easeKeyframe } from './curves';
import type { Keyframe, Track, Vec2 } from './types';

/**
 * Curved motion paths (ROADMAP F4 item 9b). A position key (one that sets left or top) may carry bezier
 * handles; once any key of a track does, left / top travel along one bezier per segment instead of each prop on
 * its own line. The path is walked by arc length (a LUT per segment), so the key's easing sets the speed along the
 * path and a straight segment plays as before. With `auto`, the distance travelled gets the same monotone cubic as
 * any other prop, so the speed carries on through curved middle keys. Pure, cached per keyframes array.
 */

const LUT_STEPS = 24;

interface Segment {
    a: Keyframe;
    b: Keyframe;
    p: [Vec2, Vec2, Vec2, Vec2];
    /** arc length at LUT_STEPS + 1 even steps of the bezier parameter */
    lut: number[];
}

interface SpatialIndex {
    keys: Keyframe[];
    segs: Segment[];
    /** distance along the path at each key */
    dist: number[];
    slopes?: number[];
}

/** A key that sets left or top; the other coordinate is the track's value at that time (see `KeyPosition`). */
const isPositionKey = (k: Keyframe) =>
    typeof k.props.left === 'number' || typeof k.props.top === 'number';
/** left / top of a position key, its missing coordinate filled in by the sampler. */
export type KeyPosition = (k: Keyframe) => Vec2;

function bezier(p: Segment['p'], u: number): Vec2 {
    const v = 1 - u;
    const a = v * v * v;
    const b = 3 * v * v * u;
    const c = 3 * v * u * u;
    const d = u * u * u;
    return [
        a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0],
        a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1],
    ];
}

function segment(a: Keyframe, b: Keyframe, posOf: KeyPosition): Segment {
    const p0 = posOf(a);
    const p3 = posOf(b);
    const out = a.path?.out ?? [0, 0];
    const inn = b.path?.in ?? [0, 0];
    const p: Segment['p'] = [
        p0,
        [p0[0] + out[0], p0[1] + out[1]],
        [p3[0] + inn[0], p3[1] + inn[1]],
        p3,
    ];
    const lut = [0];
    let prev = p0;
    for (let i = 1; i <= LUT_STEPS; i++) {
        const q = bezier(p, i / LUT_STEPS);
        lut.push(lut[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1]));
        prev = q;
    }
    return { a, b, p, lut };
}

/** Per keyframes array; the rest position is part of the key (a missing coordinate may come from it). */
const cache = new WeakMap<Keyframe[], { rest: string; idx: SpatialIndex | null }>();

function spatialIndex(track: Track, posOf: KeyPosition): SpatialIndex | null {
    const rest = `${track.rest.left},${track.rest.top}`;
    const hit = cache.get(track.keyframes);
    if (hit && hit.rest === rest) return hit.idx;
    const keys = positionKeys(track);
    let idx: SpatialIndex | null = null;
    if (keys.length > 1 && keys.some((k) => k.path?.in || k.path?.out)) {
        const segs = keys.slice(1).map((b, i) => segment(keys[i], b, posOf));
        const dist = [0];
        for (const s of segs) dist.push(dist[dist.length - 1] + s.lut[LUT_STEPS]);
        idx = { keys, segs, dist };
    }
    cache.set(track.keyframes, { rest, idx });
    return idx;
}

/** Fritsch–Butland slopes of the distance over time (distance only grows, so the curve never runs back). */
function slopesOf(idx: SpatialIndex): number[] {
    if (idx.slopes) return idx.slopes;
    const { keys, dist } = idx;
    const m = new Array<number>(keys.length).fill(0);
    for (let i = 1; i < keys.length - 1; i++) {
        const h0 = keys[i].time - keys[i - 1].time;
        const h1 = keys[i + 1].time - keys[i].time;
        if (h0 <= 0 || h1 <= 0) continue;
        const d0 = (dist[i] - dist[i - 1]) / h0;
        const d1 = (dist[i + 1] - dist[i]) / h1;
        if (d0 <= 0 || d1 <= 0) continue;
        m[i] = (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
    }
    idx.slopes = m;
    return m;
}

/** The bezier parameter at arc length `s` along the segment. */
function paramAt(seg: Segment, s: number): number {
    const { lut } = seg;
    const len = lut[LUT_STEPS];
    if (s <= 0 || len <= 0) return 0;
    if (s >= len) return 1;
    let i = 1;
    while (lut[i] < s) i++;
    const f = (s - lut[i - 1]) / (lut[i] - lut[i - 1] || 1);
    return (i - 1 + f) / LUT_STEPS;
}

/**
 * left / top at `t` on a track with a curved path, or null (no handles, or `t` outside the position keys: the
 * props are sampled as usual there).
 */
export function spatialAt(
    track: Track,
    t: number,
    posOf: KeyPosition,
): { left: number; top: number } | null {
    const idx = spatialIndex(track, posOf);
    if (!idx) return null;
    const { keys, segs, dist } = idx;
    if (t <= keys[0].time || t >= keys[keys.length - 1].time) return null;
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (keys[mid].time <= t) lo = mid;
        else hi = mid - 1;
    }
    const seg = segs[lo];
    const h = seg.b.time - seg.a.time;
    const s = (t - seg.a.time) / h;
    const len = seg.lut[LUT_STEPS];
    const curve = seg.a.curves?.left ?? seg.a;
    let travelled: number;
    if (curve.easing === 'auto' && !curve.bezier) {
        const m = slopesOf(idx);
        const s2 = s * s;
        const s3 = s2 * s;
        const d =
            (2 * s3 - 3 * s2 + 1) * dist[lo] +
            (s3 - 2 * s2 + s) * h * m[lo] +
            (-2 * s3 + 3 * s2) * dist[lo + 1] +
            (s3 - s2) * h * m[lo + 1];
        travelled = d - dist[lo];
    } else {
        travelled = easeKeyframe(curve, s) * len;
    }
    const [left, top] = bezier(seg.p, paramAt(seg, travelled));
    return { left, top };
}

/* ══════════════════════════════ Editing ══════════════════════════════ */

const minus = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const scale = (a: Vec2, f: number): Vec2 => [a[0] * f, a[1] * f];

/**
 * A smooth path through the position keys (Catmull-Rom → bezier): each middle key gets handles along the line
 * from the key before to the key after; the first and last keys point a third of the way to their neighbour.
 */
export function smoothPathHandles(track: Track, posOf: KeyPosition): Track {
    const keys = positionKeys(track);
    if (keys.length < 2) return track;
    const handles = new Map<string, Keyframe['path']>();
    keys.forEach((k, i) => {
        const p = posOf(k);
        if (i === 0) handles.set(k.id, { out: scale(minus(posOf(keys[1]), p), 1 / 3) });
        else if (i === keys.length - 1)
            handles.set(k.id, { in: scale(minus(posOf(keys[i - 1]), p), 1 / 3) });
        else {
            const out = scale(minus(posOf(keys[i + 1]), posOf(keys[i - 1])), 1 / 6);
            handles.set(k.id, { in: [-out[0], -out[1]], out });
        }
    });
    return {
        ...track,
        keyframes: track.keyframes.map((k) =>
            handles.has(k.id) ? { ...k, path: handles.get(k.id) } : k,
        ),
    };
}

/** The track with straight motion paths again (no handles). */
export function straightPath(track: Track): Track {
    return {
        ...track,
        keyframes: track.keyframes.map((k) => {
            if (!k.path) return k;
            const { path: _drop, ...rest } = k;
            return rest;
        }),
    };
}

/** True when the track has a curved path. */
export const hasCurvedPath = (track: Track) =>
    positionKeys(track).length > 1 && track.keyframes.some((k) => k.path?.in || k.path?.out);

/** The position keys of a track (left or top keyed), by time. */
export const positionKeys = (track: Track) => track.keyframes.filter(isPositionKey);
