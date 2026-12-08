import { easeKeyframe, lerpColor } from './curves';
import { positionKeys, smoothPathHandles, spatialAt, type KeyPosition } from './spatial';
import {
    ANIMATABLE_PROPS,
    type AnimProp,
    type Keyframe,
    type NumProp,
    type PropValues,
    type Track,
    type Tracks,
    type Vec2,
} from './types';

/**
 * Sampling: the value of every animated prop of a track at a time. Runs for every animated object on every
 * frame of playback, scrubbing and export, so the keys of each prop are indexed once per keyframes array
 * (tracks are immutable: an edit makes a new array) and looked up by binary search.
 *
 * - Named easings and custom beziers shape each segment on its own (as before 2026-12-04).
 * - `auto` (smooth) fits a monotone cubic through the neighbouring keys of that prop: motion keeps its speed
 *   through middle keys, eases in and out of the first and last key, and never overshoots a key.
 * - `cycle` repeats first → last key after the last key (loop, ping-pong, offset).
 * - A key's `curves[prop]` (graph editor) replaces its easing for that prop only.
 * - Curved motion paths (`./spatial`) move left / top together along a bezier; `orient` turns the object along it.
 */

interface PropIndex {
    /** keys that set this prop, by time */
    pts: Keyframe[];
    /** auto tangents (value per ms) for each key, computed on first use */
    slopes?: number[];
}

const indexCache = new WeakMap<Keyframe[], Map<AnimProp, PropIndex | null>>();

function propIndex(keys: Keyframe[], prop: AnimProp): PropIndex | null {
    let byProp = indexCache.get(keys);
    if (!byProp) {
        byProp = new Map();
        indexCache.set(keys, byProp);
    }
    let idx = byProp.get(prop);
    if (idx === undefined) {
        const pts = keys.filter((k) => k.props[prop] !== undefined);
        idx = pts.length ? { pts } : null;
        byProp.set(prop, idx);
    }
    return idx;
}

/**
 * Fritsch–Butland tangents: the weighted harmonic mean of the slopes on each side, 0 where the motion turns
 * (or at the first and last key). This keeps the curve monotone between keys, so it never overshoots.
 */
function slopesOf(idx: PropIndex, prop: AnimProp): number[] {
    if (idx.slopes) return idx.slopes;
    const { pts } = idx;
    const v = pts.map((k) => Number(k.props[prop]));
    const m = new Array<number>(pts.length).fill(0);
    for (let i = 1; i < pts.length - 1; i++) {
        const h0 = pts[i].time - pts[i - 1].time;
        const h1 = pts[i + 1].time - pts[i].time;
        if (h0 <= 0 || h1 <= 0) continue;
        const d0 = (v[i] - v[i - 1]) / h0;
        const d1 = (v[i + 1] - v[i]) / h1;
        if (d0 * d1 <= 0) continue;
        m[i] = (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
    }
    idx.slopes = m;
    return m;
}

function hermite(a: number, b: number, ma: number, mb: number, h: number, s: number): number {
    const s2 = s * s;
    const s3 = s2 * s;
    return (
        (2 * s3 - 3 * s2 + 1) * a +
        (s3 - 2 * s2 + s) * h * ma +
        (-2 * s3 + 3 * s2) * b +
        (s3 - s2) * h * mb
    );
}

function sampleProp(idx: PropIndex, prop: AnimProp, t: number): number | string {
    const { pts } = idx;
    if (t <= pts[0].time) return pts[0].props[prop]!;
    const last = pts[pts.length - 1];
    if (t >= last.time) return last.props[prop]!;
    // the last key at or before t (never the last key itself: t is before it)
    let lo = 0;
    let hi = pts.length - 2;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (pts[mid].time <= t) lo = mid;
        else hi = mid - 1;
    }
    const a = pts[lo];
    const b = pts[lo + 1];
    const p = (t - a.time) / (b.time - a.time);
    const av = a.props[prop]!;
    const bv = b.props[prop]!;
    const curve = a.curves?.[prop as NumProp] ?? a;
    if (typeof av === 'string' || typeof bv === 'string')
        return lerpColor(String(av), String(bv), easeKeyframe(a, p));
    if (curve.easing === 'auto' && !curve.bezier) {
        const m = slopesOf(idx, prop);
        return hermite(av, bv, m[lo], m[lo + 1], b.time - a.time, p);
    }
    return av + (bv - av) * easeKeyframe(curve, p);
}

/** Props an offset cycle carries on from cycle to cycle; the others simply loop. */
const OFFSET_PROPS: ReadonlySet<AnimProp> = new Set(['left', 'top', 'angle']);

/** Time inside first → last key for a cycling track, and how many whole cycles have passed. */
function cycleTime(track: Track, t: number): { t: number; n: number } {
    const keys = track.keyframes;
    if (!track.cycle || keys.length < 2) return { t, n: 0 };
    const first = keys[0].time;
    const last = keys[keys.length - 1].time;
    const period = last - first;
    if (period <= 0 || t <= last) return { t, n: 0 };
    const n = Math.floor((t - first) / period);
    const r = (t - first) % period;
    if (track.cycle === 'pingpong') return { t: n % 2 ? last - r : first + r, n };
    return { t: first + r, n };
}

/** left / top at a key: its own values, a coordinate it does not set sampled from the track (or its rest). */
function keyPosition(track: Track): KeyPosition {
    const coord = (prop: 'left' | 'top', k: Keyframe) => {
        const own = k.props[prop];
        if (typeof own === 'number') return own;
        const idx = propIndex(track.keyframes, prop);
        return idx ? Number(sampleProp(idx, prop, k.time)) : track.rest[prop];
    };
    return (k) => [coord('left', k), coord('top', k)];
}

/** The track with a smooth curved path through its position keys (Catmull-Rom handles). */
export const smoothTrackPath = (track: Track): Track =>
    smoothPathHandles(track, keyPosition(track));

/** Everything but `orient`: per-prop values, the curved path, cycles. */
function sampleCore(track: Track, t: number): Record<string, number | string> {
    const out: Record<string, number | string> = {};
    const keys = track.keyframes;
    if (!keys.length) return out;
    const at = cycleTime(track, t);
    for (const prop of ANIMATABLE_PROPS) {
        const idx = propIndex(keys, prop);
        if (idx) out[prop] = sampleProp(idx, prop, at.t);
    }
    const pos = spatialAt(track, at.t, keyPosition(track));
    if (pos) {
        out.left = pos.left;
        out.top = pos.top;
    }
    if (track.cycle === 'offset' && at.n > 0) {
        const first = keys[0].time;
        const last = keys[keys.length - 1].time;
        for (const prop of OFFSET_PROPS) {
            const idx = propIndex(keys, prop);
            if (!idx || typeof out[prop] !== 'number') continue;
            const gain = Number(sampleProp(idx, prop, last)) - Number(sampleProp(idx, prop, first));
            out[prop] = (out[prop] as number) + at.n * gain;
        }
    }
    return out;
}

/** Centre-independent position (left / top) at t, or null when the track never moves. */
function positionAt(track: Track, t: number): Vec2 | null {
    const s = sampleCore(track, t);
    if (typeof s.left !== 'number' && typeof s.top !== 'number') return null;
    return [
        typeof s.left === 'number' ? s.left : track.rest.left,
        typeof s.top === 'number' ? s.top : track.rest.top,
    ];
}

const degrees = (d: Vec2) => (Math.atan2(d[1], d[0]) * 180) / Math.PI;
const moved = (a: Vec2, b: Vec2): Vec2 | null => {
    const d: Vec2 = [b[0] - a[0], b[1] - a[1]];
    return Math.hypot(d[0], d[1]) > 1e-6 ? d : null;
};

/**
 * Travel direction at t in degrees, or null for a track that never moves. Measured around t (wider windows for
 * eased starts and stops); before the first move and after the last, the direction of that move.
 */
function directionAt(track: Track, t: number): number | null {
    for (const h of [0.5, 50, 500]) {
        const a = positionAt(track, t - h);
        const b = positionAt(track, t + h);
        if (!a || !b) return null;
        const d = moved(a, b);
        if (d) return degrees(d);
    }
    const keys = positionKeys(track).length > 1 ? positionKeys(track) : track.keyframes;
    let best: number | null = null;
    for (let i = 1; i < keys.length; i++) {
        const a = positionAt(track, keys[i - 1].time);
        const b = positionAt(track, keys[i].time);
        const d = a && b ? moved(a, b) : null;
        if (!d) continue;
        best = degrees(d);
        if (keys[i - 1].time >= t) break; // the first move after t
    }
    return best;
}

export function sampleTrack(track: Track, t: number): PropValues {
    const out = sampleCore(track, t);
    if (track.orient) {
        const dir = directionAt(track, t);
        if (dir !== null)
            out.angle = (typeof out.angle === 'number' ? out.angle : track.rest.angle) + dir;
    }
    return out as PropValues;
}

/**
 * Sampled values as an object may take them: Fabric mirrors an object given a negative scale, so an overshooting
 * shrink stops at 0 (BUG-251).
 */
export function unmirrored<T extends PropValues>(values: T): T {
    if (values.scaleX !== undefined) values.scaleX = Math.max(0, values.scaleX);
    if (values.scaleY !== undefined) values.scaleY = Math.max(0, values.scaleY);
    return values;
}

/** Props that appear in at least one keyframe of the track, in canonical order. */
export function usedProps(track: Track): AnimProp[] {
    return ANIMATABLE_PROPS.filter((p) => propIndex(track.keyframes, p) !== null);
}

/* ══════════════════════════════ Stepped view ══════════════════════════════ */

const steppedCache = new WeakMap<Tracks, Tracks>();

/**
 * Blocking preview (pose-to-pose): every key holds until the next one. A view only: the board shows it while
 * `steppedPreview` is on, the saved tracks and every export keep their curves.
 */
export function steppedTracks(tracks: Tracks): Tracks {
    const hit = steppedCache.get(tracks);
    if (hit) return hit;
    const out: Tracks = {};
    for (const [id, tr] of Object.entries(tracks)) {
        out[id] = {
            ...tr,
            keyframes: tr.keyframes.map((k) => ({
                ...k,
                easing: 'hold',
                bezier: undefined,
                curves: undefined,
            })),
        };
    }
    steppedCache.set(tracks, out);
    return out;
}

/** The tracks the board plays: stepped while the blocking preview is on, else the tracks themselves. */
export const viewTracks = (s: { tracks: Tracks; steppedPreview?: boolean }): Tracks =>
    s.steppedPreview ? steppedTracks(s.tracks) : s.tracks;
