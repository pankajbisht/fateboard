import { solveFK } from '../rig/fk';
import { footBottom } from '../rig/grounding';
import { clampPose } from '../rig/limits';
import { buildSkeleton, type Skeleton } from '../rig/skeleton';
import { NO_EFFECTS } from '../schema/effects';
import type { Body, Character, Pose } from '../schema/types';
import type { FaceFrame } from './face';
import type { Moved } from './gait';
import { posturePose, type Beat } from './posture';
import type { Acting } from './types';

/**
 * One drawn frame of a character acting (docs/COMBAT_PACK.md §10): the body motion on top of its own pose, the
 * face values (blink, gaze, mouth shape, emotion) and the wind on its hair, as a plain Character the renderer draws
 * like any other. Used by scene clips (several people) and character clips (one person, Character mode).
 */
export interface ActWind {
    /** wind already blowing (the scene's), 0..1: the motion goes on top of it */
    base: number;
    /** where it blows, in the character's rig (effects `windDir`, degrees) */
    dir: number;
}

/** one skeleton per body (a clip asks for the same body every frame) */
const SKELETONS = new WeakMap<Body, Skeleton>();
export function skeletonOf(body: Body): Skeleton {
    let s = SKELETONS.get(body);
    if (!s) {
        s = buildSkeleton(body);
        SKELETONS.set(body, s);
    }
    return s;
}

/** In the air: the body raised so its lowest foot is `lift` cm off the floor, whatever its legs are doing. */
function airborne(body: Body, pose: Pose, lift: number): Pose {
    const skel = skeletonOf(body);
    const flat = clampPose({ ...pose, rootOffset: { ...pose.rootOffset, y: 0 }, ground: 'air' });
    const posed = solveFK(skel, flat);
    const low = Math.min(footBottom(skel, posed, 'L'), footBottom(skel, posed, 'R'));
    return { ...flat, rootOffset: { ...pose.rootOffset, y: +(lift - low).toFixed(2) } };
}

/** The body of frame `beat`: its pose (raised when in the air) and the foot it stands on (for walking across). */
export function actPose(c: Character, acting: Acting, beat: Beat): Moved {
    const m = posturePose(acting.posture, c.rig.pose, beat, c.body, acting.combo);
    return m.lift === null ? m : { ...m, pose: airborne(c.body, m.pose, m.lift) };
}

export function actCharacter(
    c: Character,
    acting: Acting,
    f: FaceFrame,
    beat: Beat,
    wind: ActWind,
    moved: Moved = actPose(c, acting, beat),
): Character {
    const pose = moved.pose;
    const w = f.wind === null ? null : Math.min(1, wind.base + f.wind * (1 - wind.base));
    return {
        ...c,
        body: { ...c.body, overridden: [...new Set([...c.body.overridden, 'posture'])] },
        face: {
            ...c.face,
            blink: f.blink ?? c.face.blink,
            gaze: f.gaze ?? c.face.gaze,
            viseme: f.viseme ?? c.face.viseme,
        },
        emotion: f.emotion ?? c.emotion,
        rig: { pose: { ...pose, id: 'acting-clip', name: 'Acting clip' } },
        ...(w === null
            ? {}
            : { effects: { ...NO_EFFECTS, ...c.effects, wind: +w.toFixed(3), windDir: wind.dir } }),
    };
}

/** A stable number from an id (FNV-1a), so each character gets its own timing. */
export function hashId(s: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    return h >>> 0;
}

/** Drawings a second ("on twos") and the most drawings a clip may have (memory on a 4 GB phone). */
export const ACT_FPS = 12;
export const MAX_DRAWINGS = 72;
/** combos and sequences past ten seconds get more drawings (the frame cache draws them smaller to fit) */
export const LONG_DRAWINGS = 160;

/** How many drawings and how fast, for a clip of `seconds`: longer clips drop to a lower rate. */
export function actTiming(
    seconds: number,
    maxDrawings = seconds > 10 ? LONG_DRAWINGS : MAX_DRAWINGS,
) {
    const max = Math.max(12, maxDrawings);
    const n = Math.max(2, Math.min(max, Math.round(seconds * ACT_FPS)));
    return { n, fps: n / seconds };
}
