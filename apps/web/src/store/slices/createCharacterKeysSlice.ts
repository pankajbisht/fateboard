import type { EasingName } from '@/animation/types';
import { dragEnd, endAt, turnJoint, type LimbEnd, type Pins } from '@/character/rig/limbDrag';
import {
    DEFAULT_POSE_EASING,
    EMPTY_POSE_TRACK,
    breakdownAt,
    clampTime,
    moveKey,
    putKey,
    removeKey,
    setSeconds,
    updateKey,
    type PoseKeyKind,
    type PoseTrack,
} from '@/character/rig/poseTrack';
import type { V3 } from '@/character/rig/math';
import { buildSkeleton, type Skeleton } from '@/character/rig/skeleton';
import type { StudioEdit } from '@/character/studio/edit';
import type { Character, Euler, JointId, Pose } from '@/character/schema/types';
import type { SliceCreator } from '../types';

/**
 * Character Studio skeleton keys (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"): turn joints and
 * drag hands and feet (Poses tab), pin hands and feet, and key whole poses on a track (Animate tab, Keys) that
 * `placeCharacterKeysClip` (Fight slice) bakes into a page clip. Posing edits the studio character through
 * `editStudioCharacter` (its undo history; a drag or slider merges into one step). The track lives for the session:
 * it is saved inside the clip it places, not with the character.
 */
export interface CharacterKeysSlice {
    /** The studio's keyed poses. */
    poseTrack: PoseTrack;
    /** The key strip's playhead, seconds: new keys go here. */
    poseKeyTime: number;
    setPoseKeyTime: (t: number) => void;
    /** Keys the studio character's pose at the playhead (replacing a key there). Returns false without one. */
    keyStudioPose: (kind?: PoseKeyKind) => boolean;
    /**
     * A breakdown at the playhead, `bias` of the way from the key before to the key after (0..1); the studio shows
     * it. Returns false when the playhead is not between two keys.
     */
    keyPoseBreakdown: (bias: number) => boolean;
    movePoseKey: (id: string, t: number) => void;
    removePoseKey: (id: string) => void;
    setPoseKeyEasing: (id: string, easing: EasingName) => void;
    setPoseKeyKind: (id: string, kind: PoseKeyKind) => void;
    /** The clip's length (1–10 s); keys past a shorter end are dropped. */
    setPoseTrackSeconds: (seconds: number) => void;
    clearPoseTrack: () => void;
    /** Moves the playhead to a key and shows its pose in the studio (key again to change it). */
    goToPoseKey: (id: string) => void;
    /** The joint the Poses tab's sliders turn. */
    studioPoseJoint: JointId;
    setStudioPoseJoint: (j: JointId) => void;
    /** Hands and feet held where they were (world cm, before grounding). */
    studioPins: Pins;
    /** Pins a hand or foot where it is now, or lets it go. */
    toggleStudioPin: (end: LimbEnd) => void;
    /** Turns a joint inside its limits; pinned hands and feet stay put. */
    turnStudioJoint: (j: JointId, e: Euler) => void;
    /** A hand or foot dragged to `target` (world cm, before grounding; `render/poseHandles.ts`). */
    dragStudioEnd: (end: LimbEnd, target: V3) => void;
}

interface Peers {
    studioCharacter: Character | null;
    editStudioCharacter: (edit: StudioEdit, historyKey?: string) => void;
}

/** one skeleton per body: posing asks for the same body on every pointer move (not `acting/act`'s cache: that
 * module brings the motion tables into the store chunk) */
const SKELETONS = new WeakMap<Character['body'], Skeleton>();
const skeletonOf = (body: Character['body']) => {
    let s = SKELETONS.get(body);
    if (!s) SKELETONS.set(body, (s = buildSkeleton(body)));
    return s;
};

const newKeyId = () => `pk-${crypto.randomUUID().slice(0, 8)}`;
/** a pose made in the studio is no longer the library pose it started from */
const named = (p: Pose, name: string): Pose => ({ ...p, id: 'custom', name, category: 'custom' });

export const createCharacterKeysSlice: SliceCreator<CharacterKeysSlice> = (set, get) => {
    const peers = () => get() as Peers & CharacterKeysSlice;
    const show = (pose: Pose, historyKey?: string) =>
        peers().editStudioCharacter({ pose }, historyKey);

    return {
        poseTrack: EMPTY_POSE_TRACK,
        poseKeyTime: 0,
        setPoseKeyTime: (t) => set({ poseKeyTime: clampTime(peers().poseTrack, t) }),

        keyStudioPose: (kind = 'key') => {
            const { studioCharacter: c, poseTrack, poseKeyTime } = peers();
            if (!c) return false;
            const t = clampTime(poseTrack, poseKeyTime);
            const at = poseTrack.keys.find((k) => Math.abs(k.t - t) < 0.005);
            set({
                poseTrack: putKey(poseTrack, {
                    id: at?.id ?? newKeyId(),
                    t,
                    pose: c.rig.pose,
                    kind,
                    easing: at?.easing ?? DEFAULT_POSE_EASING,
                }),
            });
            return true;
        },

        keyPoseBreakdown: (bias) => {
            const { poseTrack, poseKeyTime } = peers();
            const b = Math.min(1, Math.max(0, bias));
            const pose = breakdownAt(poseTrack, poseKeyTime, b);
            if (!pose) return false;
            show(named(pose, `Breakdown ${Math.round(b * 100)}%`), 'pose-breakdown');
            return peers().keyStudioPose('breakdown');
        },

        movePoseKey: (id, t) => set({ poseTrack: moveKey(peers().poseTrack, id, t) }),
        removePoseKey: (id) => set({ poseTrack: removeKey(peers().poseTrack, id) }),
        setPoseKeyEasing: (id, easing) =>
            set({ poseTrack: updateKey(peers().poseTrack, id, { easing }) }),
        setPoseKeyKind: (id, kind) =>
            set({ poseTrack: updateKey(peers().poseTrack, id, { kind }) }),
        setPoseTrackSeconds: (seconds) => {
            const poseTrack = setSeconds(peers().poseTrack, seconds);
            set({ poseTrack, poseKeyTime: clampTime(poseTrack, peers().poseKeyTime) });
        },
        clearPoseTrack: () =>
            set({ poseTrack: { ...EMPTY_POSE_TRACK, seconds: peers().poseTrack.seconds } }),

        goToPoseKey: (id) => {
            const k = peers().poseTrack.keys.find((x) => x.id === id);
            if (!k) return;
            set({ poseKeyTime: k.t });
            show(k.pose);
        },

        studioPoseJoint: 'upperArmL',
        setStudioPoseJoint: (j) => set({ studioPoseJoint: j }),
        studioPins: {},
        toggleStudioPin: (end) => {
            const { studioCharacter: c, studioPins } = peers();
            if (!c) return;
            const { [end]: was, ...rest } = studioPins;
            set({
                studioPins: was
                    ? rest
                    : { ...rest, [end]: endAt(skeletonOf(c.body), c.rig.pose, end) },
            });
        },

        turnStudioJoint: (j, e) => {
            const { studioCharacter: c, studioPins } = peers();
            if (!c) return;
            const p = turnJoint(skeletonOf(c.body), c.rig.pose, j, e, studioPins);
            show(named(p, 'Custom pose'), `joint-${j}`);
        },

        dragStudioEnd: (end, target) => {
            const { studioCharacter: c, studioPins } = peers();
            if (!c) return;
            const p = dragEnd(skeletonOf(c.body), c.rig.pose, end, target, studioPins);
            show(named(p, 'Custom pose'), `drag-${end}`);
        },
    };
};
