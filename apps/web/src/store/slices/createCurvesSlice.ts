import { hasCurvedPath, straightPath } from '@/animation/spatial';
import { smoothTrackPath } from '@/animation/sampling';
import type { CurveSpec, Keyframe, NumProp, PathHandles, Track, Tracks } from '@/animation/engine';
import type { SliceCreator } from '../types';

/**
 * Graph editor and curved motion paths (ROADMAP F4 item 9b): one prop's curve between two keys, bezier handles of
 * the position path, smoothing / straightening a whole path, orient along the path. Like the Pose slice, the
 * tracks and their history stay in the Animation slice: each action is a `beginEdit` step (drags pass a coalesce
 * key, so one drag is one step), writes `tracks` and shows the playhead again. Spread before Animation.
 */
export interface CurvesSlice {
    /** One prop's curve from this key to the next; null = the key's own easing again. */
    setKeyCurve: (
        objectId: string,
        keyframeId: string,
        prop: NumProp,
        curve: CurveSpec | null,
        coalesceKey?: string,
    ) => void;
    /** Bezier handles of a position key's motion path; null = straight at this key. */
    setKeyPathHandles: (
        objectId: string,
        keyframeId: string,
        path: PathHandles | null,
        coalesceKey?: string,
    ) => void;
    /** A smooth curve through every position key of the track (replaces its handles). */
    smoothMotionPath: (objectId: string) => void;
    /** Straight lines between the position keys again. */
    straightenMotionPath: (objectId: string) => void;
    /** Turn the object along its motion path, on top of its own rotation. */
    setTrackOrient: (objectId: string, on: boolean) => void;
}

interface Peers {
    tracks: Tracks;
    currentTime: number;
    beginEdit: (coalesceKey?: string) => void;
    seek: (ms: number) => void;
}

const isPair = (v: unknown): v is [number, number] =>
    Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n));

export const createCurvesSlice: SliceCreator<CurvesSlice> = (set, get) => {
    const peers = () => get() as Peers;

    /** Replaces one track (one undo step, or part of the drag named by `coalesceKey`) and shows the playhead. */
    const commit = (track: Track, coalesceKey?: string) => {
        peers().beginEdit(coalesceKey);
        set({ tracks: { ...peers().tracks, [track.objectId]: track } });
        peers().seek(peers().currentTime);
    };

    const mapKey = (objectId: string, keyframeId: string, fn: (k: Keyframe) => Keyframe) => {
        const tr = peers().tracks[objectId];
        if (!tr?.keyframes.some((k) => k.id === keyframeId)) return null;
        return { ...tr, keyframes: tr.keyframes.map((k) => (k.id === keyframeId ? fn(k) : k)) };
    };

    return {
        setKeyCurve: (objectId, keyframeId, prop, curve, coalesceKey) => {
            const next = mapKey(objectId, keyframeId, (k) => {
                const curves = { ...k.curves };
                if (curve) curves[prop] = { ...curve };
                else delete curves[prop];
                const { curves: _old, ...rest } = k;
                return Object.keys(curves).length ? { ...rest, curves } : rest;
            });
            if (next) commit(next, coalesceKey);
        },

        setKeyPathHandles: (objectId, keyframeId, path, coalesceKey) => {
            const clean: PathHandles = {};
            if (isPair(path?.in)) clean.in = [path.in[0], path.in[1]];
            if (isPair(path?.out)) clean.out = [path.out[0], path.out[1]];
            const next = mapKey(objectId, keyframeId, (k) => {
                const { path: _old, ...rest } = k;
                return clean.in || clean.out ? { ...rest, path: clean } : rest;
            });
            if (next) commit(next, coalesceKey);
        },

        smoothMotionPath: (objectId) => {
            const tr = peers().tracks[objectId];
            if (!tr) return;
            const next = smoothTrackPath(tr);
            if (next !== tr) commit(next);
        },

        straightenMotionPath: (objectId) => {
            const tr = peers().tracks[objectId];
            if (!tr || !hasCurvedPath(tr)) return;
            commit(straightPath(tr));
        },

        setTrackOrient: (objectId, on) => {
            const tr = peers().tracks[objectId];
            if (!tr || !!tr.orient === on) return;
            const { orient: _old, ...rest } = tr;
            commit(on ? { ...rest, orient: true } : rest);
        },
    };
};
