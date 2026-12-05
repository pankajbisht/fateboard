import { easeKeyframe } from '@/animation/curves';
import type { EasingName } from '@/animation/types';
import { ACTING_SECONDS } from '../acting/types';
import { parsePose } from '../schema/parse';
import type { Pose } from '../schema/types';
import { blendPoses } from './poseOps';

/**
 * Keyed poses of one character over a clip (pro animation phase 5, docs/ROADMAP.md F4 9e): the studio keys whole
 * poses at times, and every drawing in between is `blendPoses` of the two keys around it, eased by the earlier
 * key's easing (the phase 1 curves). A track is saved inside a page clip's recipe, so it is plain JSON.
 */

/** As on the board's timeline (phase 1): only how a key is drawn and picked; sampling treats them alike. */
export type PoseKeyKind = 'key' | 'breakdown' | 'inbetween';
export const POSE_KEY_KINDS: readonly PoseKeyKind[] = ['key', 'breakdown', 'inbetween'];

export interface PoseKeyframe {
    id: string;
    /** seconds from the clip's start */
    t: number;
    pose: Pose;
    kind: PoseKeyKind;
    /** how the move from this key to the next one goes ('hold' = stays until the next key) */
    easing: EasingName;
}

export interface PoseTrack {
    /** the clip's length, seconds (`ACTING_SECONDS`) */
    seconds: number;
    /** sorted by time; at most one key per time */
    keys: PoseKeyframe[];
}

export const DEFAULT_POSE_EASING: EasingName = 'auto';
export const EMPTY_POSE_TRACK: PoseTrack = { seconds: 3, keys: [] };

/** Two keys this close (seconds) are at the same time. */
const SAME = 0.005;
const round = (t: number) => Math.round(t * 1000) / 1000;
const byTime = (a: PoseKeyframe, b: PoseKeyframe) => a.t - b.t;

export const clampSeconds = (s: number) =>
    Math.min(ACTING_SECONDS.max, Math.max(ACTING_SECONDS.min, Number.isFinite(s) ? s : 3));
export const clampTime = (track: PoseTrack, t: number) =>
    round(Math.min(track.seconds, Math.max(0, Number.isFinite(t) ? t : 0)));

/** Adds `key` at its time; a key already at that time is replaced. */
export function putKey(track: PoseTrack, key: PoseKeyframe): PoseTrack {
    const k = { ...key, t: clampTime(track, key.t) };
    const keys = track.keys.filter((x) => x.id !== k.id && Math.abs(x.t - k.t) > SAME);
    return { ...track, keys: [...keys, k].sort(byTime) };
}

/** Moves a key to `t`; a different key at that time gives way. */
export function moveKey(track: PoseTrack, id: string, t: number): PoseTrack {
    const k = track.keys.find((x) => x.id === id);
    return k ? putKey(track, { ...k, t }) : track;
}

export function removeKey(track: PoseTrack, id: string): PoseTrack {
    return { ...track, keys: track.keys.filter((x) => x.id !== id) };
}

export function updateKey(
    track: PoseTrack,
    id: string,
    patch: Partial<Pick<PoseKeyframe, 'kind' | 'easing' | 'pose'>>,
): PoseTrack {
    return { ...track, keys: track.keys.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
}

/** A shorter clip drops the keys past its end. */
export function setSeconds(track: PoseTrack, seconds: number): PoseTrack {
    const s = clampSeconds(seconds);
    return { seconds: s, keys: track.keys.filter((k) => k.t <= s + SAME) };
}

/** The keys strictly before and after `t` (a key at `t` itself is neither). */
export function neighbours(track: PoseTrack, t: number) {
    let before: PoseKeyframe | undefined;
    let after: PoseKeyframe | undefined;
    for (const k of track.keys) {
        if (k.t < t - SAME) before = k;
        else if (k.t > t + SAME && !after) after = k;
    }
    return { before, after };
}

/** A breakdown at `t`: `bias` of the way from the key before to the key after (null without both). */
export function breakdownAt(track: PoseTrack, t: number, bias: number): Pose | null {
    const { before, after } = neighbours(track, t);
    return before && after ? blendPoses(before.pose, after.pose, bias) : null;
}

/**
 * The pose at `t` (null when nothing is keyed). Before the first key and after the last one the pose holds.
 * `stepped` = blocking preview: every key holds until the next one, nothing is in-betweened.
 */
export function samplePoseTrack(track: PoseTrack, t: number, stepped = false): Pose | null {
    const keys = track.keys;
    if (!keys.length) return null;
    if (t <= keys[0].t) return keys[0].pose;
    const last = keys[keys.length - 1];
    if (t >= last.t) return last.pose;
    let i = 0;
    while (keys[i + 1].t <= t) i++;
    const a = keys[i];
    const b = keys[i + 1];
    if (stepped) return a.pose;
    const w = easeKeyframe({ easing: a.easing }, (t - a.t) / (b.t - a.t));
    return blendPoses(a.pose, b.pose, w);
}

const EASINGS_OK = new Set<string>([
    'linear',
    'hold',
    'auto',
    'easeInCubic',
    'easeOutCubic',
    'easeInOutCubic',
]);

/** Easings offered for pose keys: the ones that stay between the two poses (no overshoot). */
export const POSE_EASINGS = [...EASINGS_OK] as EasingName[];

/** A saved track, validated (null when it has no usable key). */
export function parsePoseTrack(raw: unknown): PoseTrack | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (!Array.isArray(r.keys)) return null;
    let track: PoseTrack = { seconds: clampSeconds(Number(r.seconds)), keys: [] };
    for (const item of r.keys) {
        if (!item || typeof item !== 'object') continue;
        const k = item as Record<string, unknown>;
        if (typeof k.id !== 'string' || typeof k.t !== 'number' || !Number.isFinite(k.t)) continue;
        if (k.t < 0 || k.t > track.seconds + SAME) continue;
        track = putKey(track, {
            id: k.id,
            t: k.t,
            pose: parsePose(k.pose),
            kind: POSE_KEY_KINDS.includes(k.kind as PoseKeyKind) ? (k.kind as PoseKeyKind) : 'key',
            easing: EASINGS_OK.has(k.easing as string)
                ? (k.easing as EasingName)
                : DEFAULT_POSE_EASING,
        });
    }
    return track.keys.length ? track : null;
}
