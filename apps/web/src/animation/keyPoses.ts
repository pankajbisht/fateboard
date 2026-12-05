import { lerpColor } from './curves';
import { sampleTrack, usedProps } from './sampling';
import type { FullProps, KeyKind, Keyframe, PropValues, Track, Tracks } from './types';

/**
 * Pose-to-pose editing on keyframe tracks (pure: no canvas, no store). Key poses tell the story, breakdowns
 * decide how one pose turns into the next, in-betweens fill the rest. The Pose slice runs these on the
 * store's tracks; history, selection and applying to the board stay there.
 */

export interface KeyRef {
    objectId: string;
    keyframeId: string;
}

/** Two keys closer than this are the same key (as in `mergeKeyframes`). */
const SAME_TIME = 1;
const DEFAULT_EASING = 'easeInOutQuad';

export const kindOf = (k: Keyframe): KeyKind => k.kind ?? 'key';

const newId = () => Math.random().toString(36).slice(2, 10);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const keyAt = (track: Track, t: number) =>
    track.keyframes.find((k) => Math.abs(k.time - t) < SAME_TIME);

/** The track with `key` in place of any key at the same time, sorted by time. */
export function putKey(track: Track, key: Keyframe): Track {
    const keyframes = track.keyframes.filter((k) => Math.abs(k.time - key.time) >= SAME_TIME);
    keyframes.push(key);
    keyframes.sort((a, b) => a.time - b.time);
    return { ...track, keyframes };
}

/**
 * A breakdown at `t` between the key poses on either side: `bias` 0 = the pose before, 1 = the pose after
 * (the "favour" slider of pose-to-pose tools). A key already at `t` is replaced but keeps its id, so dragging
 * the slider re-blends one key. Null without a key on both sides.
 */
export function breakdownKey(track: Track, t: number, bias: number): Keyframe | null {
    const before = track.keyframes.filter((k) => k.time <= t - SAME_TIME).at(-1);
    const after = track.keyframes.find((k) => k.time >= t + SAME_TIME);
    if (!before || !after) return null;
    const w = clamp(bias, 0, 1);
    const a = sampleTrack(track, before.time);
    const b = sampleTrack(track, after.time);
    const props: Record<string, number | string> = {};
    for (const p of usedProps(track)) {
        const av = a[p];
        const bv = b[p];
        if (av === undefined || bv === undefined) continue;
        props[p] =
            typeof av === 'number' && typeof bv === 'number'
                ? av + (bv - av) * w
                : lerpColor(String(av), String(bv), w);
    }
    const hit = keyAt(track, t);
    return {
        id: hit?.id ?? newId(),
        time: Math.round(t),
        props: props as PropValues,
        easing: hit?.easing ?? before.easing,
        ...((hit ?? before).bezier ? { bezier: (hit ?? before).bezier } : {}),
        kind: 'breakdown',
    };
}

/**
 * A key holding the track's pose at `t`: every prop the track animates, from the live object when given
 * (what you see, also after an edit without auto-key), else sampled. A key already there keeps its id, curve
 * and role; a new one takes the curve of the segment it lands in.
 */
export function poseKey(track: Track, t: number, live?: FullProps): Keyframe {
    const sampled = sampleTrack(track, t);
    const props: Record<string, number | string> = {};
    for (const p of usedProps(track)) {
        const v = p !== 'reveal' && live ? (live[p] ?? sampled[p]) : sampled[p];
        if (v !== undefined) props[p] = v;
    }
    const hit = keyAt(track, t);
    const from = hit ?? track.keyframes.filter((k) => k.time < t).at(-1);
    return {
        id: hit?.id ?? newId(),
        time: Math.round(t),
        props: props as PropValues,
        easing: from?.easing ?? DEFAULT_EASING,
        ...(from?.bezier ? { bezier: from.bezier } : {}),
        kind: hit ? kindOf(hit) : 'key',
    };
}

/**
 * The selected keys spread out (factor > 1) or pulled together (< 1) around `pivot`, inside 0…duration. A key
 * that lands on another key of its track merges into it (its values win); refs keep only keys that still exist.
 */
export function retimeKeys(
    tracks: Tracks,
    refs: KeyRef[],
    pivot: number,
    factor: number,
    duration: number,
): { tracks: Tracks; refs: KeyRef[] } {
    const picked = new Map<string, Set<string>>();
    for (const r of refs) {
        if (!picked.has(r.objectId)) picked.set(r.objectId, new Set());
        picked.get(r.objectId)!.add(r.keyframeId);
    }
    const out: Tracks = { ...tracks };
    for (const [objectId, ids] of picked) {
        const tr = tracks[objectId];
        if (!tr) continue;
        let next: Track = { ...tr, keyframes: tr.keyframes.filter((k) => !ids.has(k.id)) };
        for (const k of tr.keyframes) {
            if (!ids.has(k.id)) continue;
            const time = clamp(Math.round(pivot + (k.time - pivot) * factor), 0, duration);
            const hit = keyAt(next, time);
            next = hit
                ? putKey(next, { ...hit, props: { ...hit.props, ...k.props } })
                : putKey(next, { ...k, time });
        }
        out[objectId] = next;
    }
    const alive = (r: KeyRef) => out[r.objectId]?.keyframes.some((k) => k.id === r.keyframeId);
    return { tracks: out, refs: refs.filter(alive) };
}

/**
 * Insert (delta > 0) or remove (delta < 0) time at `at`: keys after it move by delta; removing also deletes
 * the keys inside the removed span. The key on `at` stays. Unchanged tracks (and, when nothing moves, the
 * tracks object) keep their identity.
 */
export function shiftKeys(tracks: Tracks, at: number, delta: number): Tracks {
    if (!delta) return tracks;
    let out: Tracks | null = null;
    for (const [id, tr] of Object.entries(tracks)) {
        if (!tr.keyframes.some((k) => k.time >= at + SAME_TIME)) continue;
        const keyframes = tr.keyframes
            .filter((k) => delta > 0 || k.time < at + SAME_TIME || k.time > at - delta)
            .map((k) => (k.time >= at + SAME_TIME ? { ...k, time: k.time + delta } : k));
        out ??= { ...tracks };
        out[id] = { ...tr, keyframes };
    }
    return out ?? tracks;
}
