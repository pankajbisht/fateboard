import type { Canvas } from 'fabric';
import { absoluteProps } from '@/animation/absoluteProps';
import {
    MAX_DURATION,
    contentEnd,
    getAnimId,
    type CycleMode,
    type KeyKind,
    type Track,
    type Tracks,
} from '@/animation/engine';
import {
    breakdownKey,
    poseKey,
    putKey,
    retimeKeys,
    shiftKeys,
    type KeyRef,
} from '@/animation/keyPoses';
import type { SliceCreator } from '../types';

/**
 * Pose-to-pose tools for the keyframe timeline (owner request 2026-12-04, docs/ROADMAP.md F4 item 9): blocking
 * with a stepped preview, key types, key a whole pose, breakdowns, retiming and cycles. The tracks, their
 * history and the playhead stay in the Animation slice: every action here is one `beginEdit` undo step, writes
 * `tracks` and shows the result with `seek(currentTime)` (autosave follows from the Animation slice).
 * Spread before Animation.
 */
export interface PoseSlice {
    /** Blocking preview: the board holds every key until the next one. View only (export keeps the curves). */
    steppedPreview: boolean;
    setSteppedPreview: (on: boolean) => void;
    /** Marks the selected keyframes as key poses, breakdowns or in-betweens. */
    setKeyKind: (kind: KeyKind) => void;
    /** A key at the playhead on every animated (not muted) object, with what the board shows. Returns how many. */
    keyAllAnimated: () => number;
    /**
     * A breakdown at the playhead between the keys before and after it: `bias` 0 = the pose before, 1 = after.
     * On the selected objects, or every animated object when none is selected. Calls in a row (a slider drag)
     * make one undo step. Returns how many keys it set.
     */
    insertBreakdown: (bias: number) => number;
    /** Spreads (factor > 1) or tightens (< 1) the selected keyframes around the playhead. */
    retimeSelectedKeys: (factor: number) => void;
    /** Pushes every key after the playhead later; the timeline grows to keep them. */
    insertTime: (ms: number) => void;
    /** Deletes the keys in the next `ms` after the playhead and pulls the later ones in. */
    removeTime: (ms: number) => void;
    /** What a track does after its last key: repeat (loop, ping-pong, offset) or hold (null). */
    setTrackCycle: (objectId: string, cycle: CycleMode | null) => void;
}

interface Peers {
    canvas: Canvas | null;
    tracks: Tracks;
    selectedKeyframes: KeyRef[];
    currentTime: number;
    animDuration: number;
    beginEdit: (coalesceKey?: string) => void;
    seek: (ms: number) => void;
}

const MAX_FACTOR = 10;
const MIN_FACTOR = 0.1;

export const createPoseSlice: SliceCreator<PoseSlice> = (set, get) => {
    const peers = () => get() as Peers;

    /** Writes the tracks (and a longer timeline when keys moved past its end), then shows the playhead. */
    const commit = (tracks: Tracks, extra: Partial<Peers> = {}) => {
        const { animDuration } = peers();
        const end = Math.min(MAX_DURATION, contentEnd(tracks));
        set({ tracks, ...extra, ...(end > animDuration ? { animDuration: end } : {}) });
        peers().seek(peers().currentTime);
    };

    /** Animated, unmuted tracks of the selected objects, or of every object when none is selected. */
    const targetTracks = (): Track[] => {
        const { canvas, tracks } = peers();
        const ids = new Set(
            (canvas?.getActiveObjects() ?? []).map(getAnimId).filter((id): id is string => !!id),
        );
        return Object.values(tracks).filter(
            (tr) => !tr.muted && tr.keyframes.length && (!ids.size || ids.has(tr.objectId)),
        );
    };

    return {
        steppedPreview: false,

        setSteppedPreview: (on) => {
            if (on === get().steppedPreview) return;
            set({ steppedPreview: on });
            peers().seek(peers().currentTime);
        },

        setKeyKind: (kind) => {
            const { selectedKeyframes, tracks } = peers();
            if (!selectedKeyframes.length) return;
            peers().beginEdit();
            const next: Tracks = { ...tracks };
            for (const ref of selectedKeyframes) {
                const tr = next[ref.objectId];
                if (!tr) continue;
                next[ref.objectId] = {
                    ...tr,
                    keyframes: tr.keyframes.map((k) =>
                        k.id === ref.keyframeId ? { ...k, kind } : k,
                    ),
                };
            }
            commit(next);
        },

        keyAllAnimated: () => {
            const { canvas, tracks, currentTime } = peers();
            const live = new Map(
                (canvas?.getObjects() ?? []).flatMap((o) => {
                    const id = getAnimId(o);
                    return id ? [[id, o] as const] : [];
                }),
            );
            const animated = Object.values(tracks).filter((tr) => !tr.muted && tr.keyframes.length);
            if (!animated.length) return 0;
            peers().beginEdit();
            const next: Tracks = { ...tracks };
            for (const tr of animated) {
                const obj = live.get(tr.objectId);
                next[tr.objectId] = putKey(
                    tr,
                    poseKey(tr, currentTime, obj ? absoluteProps(obj) : undefined),
                );
            }
            commit(next);
            return animated.length;
        },

        insertBreakdown: (bias) => {
            const { tracks, currentTime } = peers();
            const keys = targetTracks().flatMap((tr) => {
                const k = breakdownKey(tr, currentTime, bias);
                return k ? [{ tr, k }] : [];
            });
            if (!keys.length) return 0;
            peers().beginEdit('pose:breakdown');
            const next: Tracks = { ...tracks };
            for (const { tr, k } of keys) next[tr.objectId] = putKey(tr, k);
            commit(next);
            return keys.length;
        },

        retimeSelectedKeys: (factor) => {
            const { tracks, selectedKeyframes, currentTime } = peers();
            if (!selectedKeyframes.length || !Number.isFinite(factor) || factor === 1) return;
            const f = Math.min(MAX_FACTOR, Math.max(MIN_FACTOR, factor));
            peers().beginEdit();
            const out = retimeKeys(tracks, selectedKeyframes, currentTime, f, MAX_DURATION);
            commit(out.tracks, { selectedKeyframes: out.refs });
        },

        insertTime: (ms) => {
            const d = Math.round(ms);
            if (!(d > 0)) return;
            const { tracks, currentTime } = peers();
            const next = shiftKeys(tracks, currentTime, d);
            if (next === tracks) return;
            peers().beginEdit();
            commit(next);
        },

        removeTime: (ms) => {
            const d = Math.round(ms);
            if (!(d > 0)) return;
            const { tracks, currentTime, selectedKeyframes } = peers();
            const next = shiftKeys(tracks, currentTime, -d);
            if (next === tracks) return;
            peers().beginEdit();
            const alive = (r: KeyRef) =>
                next[r.objectId]?.keyframes.some((k) => k.id === r.keyframeId);
            commit(next, { selectedKeyframes: selectedKeyframes.filter(alive) });
        },

        setTrackCycle: (objectId, cycle) => {
            const { tracks } = peers();
            const tr = tracks[objectId];
            if (!tr || (tr.cycle ?? null) === cycle) return;
            peers().beginEdit();
            const { cycle: _old, ...rest } = tr;
            commit({ ...tracks, [objectId]: cycle ? { ...rest, cycle } : rest });
        },
    };
};
