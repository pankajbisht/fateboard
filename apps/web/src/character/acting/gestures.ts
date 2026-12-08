import { EASES } from '@/character/combat/ease';
import { pose as dsl, type PoseSpec } from '@/character/data/poseDsl';
import { poseById } from '@/character/data/poses';
import { mirrorPose } from '@/character/rig/poseOps';
import type { JointId, Pose } from '@/character/schema/types';
import { seeded } from '@fateboard/core/random';
import {
    ARMS,
    ARM_R,
    SPINE,
    clock,
    kneeDip,
    phase,
    plus,
    pulse,
    swell,
    toward,
    wave,
    type Add,
    type Beat,
} from './beat';
import type { PostureId } from './types';

/**
 * Gestures of an acting clip (docs/COMBAT_PACK.md §10): the joints a gesture needs blend toward a library pose
 * (data/poses*.ts, already checked on every body), hold with a small motion of their own (a wave, a clap, a pump of
 * the fists, a sob), and come back by the last frame. Talking with the hands and dancing go through a seeded string
 * of poses, so two people never gesture in step. The rest of the body keeps the character's own pose.
 *
 * Where the library pose does not do the job, the target is written here (its own clap and laugh, with the hands
 * apart enough to move); the library's "come here" is a raised palm; the talking gestures sit lower than the library's, forearms
 * forward at the waist, as people talk. Arm angles found by searching the rig for the wrist position (both builds).
 */
const own = (id: string, s: PoseSpec): Pose => dsl(id, id, 'acting', [], s);
const CLAP = own('clap', {
    armL: { raise: 25, spread: -10, twist: -15, bend: 85 },
    armR: { raise: 25, spread: -10, twist: -15, bend: 85 },
    hands: ['open', 'open'],
});
const BECKON = own('beckon', {
    armR: { raise: 40, spread: 12, twist: 70, bend: 55 },
    hands: ['relaxed', 'open'],
});
/** both hands on the belly, the head thrown back */
const LAUGH = own('laugh', {
    armL: { spread: -5, twist: -45, bend: 88 },
    armR: { spread: -5, twist: -45, bend: 88 },
    spine: { bend: -8 },
    head: { nod: -16 },
    hands: ['open', 'open'],
});
const TALK_R = own('talk-r', {
    armR: { raise: 25, spread: 8, twist: 35, bend: 80 },
    armL: { raise: 6, bend: 18 },
    hands: ['relaxed', 'open'],
});
const TALK: readonly Pose[] = [
    own('talk-open', {
        armL: { raise: 28, spread: 6, twist: 50, bend: 70 },
        armR: { raise: 28, spread: 6, twist: 50, bend: 70 },
        hands: ['open', 'open'],
    }),
    TALK_R,
    mirrorPose(TALK_R),
    own('talk-point', {
        armR: { raise: 35, spread: 4, twist: -5, bend: 55 },
        armL: { raise: 6, bend: 18 },
        hands: ['relaxed', 'point'],
    }),
    own('talk-count', {
        armR: { raise: 25, spread: -8, twist: 10, bend: 95 },
        armL: { raise: 22, spread: -6, twist: 40, bend: 90 },
        hands: ['open', 'point'],
    }),
];

interface Gesture {
    pose: string | Pose;
    mask: JointId[];
    /** seconds to get there (and back) */
    rise: number;
    /** what moves while it holds; `w` is how far into the gesture (0..1) */
    move?: (b: Beat, w: number) => { add?: Add; yaw?: number; pitch?: number };
}

const HEAD: JointId[] = ['neck', 'head'];

export const GESTURES: Partial<Record<PostureId, Gesture>> = {
    wave: {
        pose: 'wave',
        mask: ARM_R,
        rise: 0.4,
        move: (b, w) => ({ add: { upperArmR: { y: 22 * wave(b, 2.5) * w } } }),
    },
    shrug: { pose: 'shrug', mask: [...ARMS, ...HEAD], rise: 0.45 },
    bow: { pose: 'bow', mask: [...SPINE, ...ARMS], rise: 0.8 },
    point: { pose: 'point', mask: ARMS, rise: 0.35 },
    'thumbs-up': { pose: 'thumbs-up', mask: ARMS, rise: 0.35 },
    salute: { pose: 'salute', mask: ARMS, rise: 0.35 },
    'cross-arms': { pose: 'arms-crossed', mask: ARMS, rise: 0.6 },
    stretch: { pose: 'stretch', mask: [...ARMS, ...SPINE], rise: 1 },
    think: {
        pose: 'thinking',
        mask: [...ARMS, ...HEAD],
        rise: 0.6,
        // the head tilts slowly one way and the other while the thought goes round
        move: (b, w) => ({ add: { head: { z: 3 * wave(b, 0.3) * w } } }),
    },
    facepalm: {
        pose: 'facepalm',
        mask: [...ARMS, ...SPINE],
        rise: 0.5,
        move: (b, w) => ({ yaw: 7 * wave(b, 1.1) * w }),
    },
    clap: {
        pose: CLAP,
        mask: ARMS,
        rise: 0.4,
        // the hands part and meet three times a second (the pose holds them together)
        move: (b, w) => {
            const s = 14 * pulse(b, 3) * w;
            return { add: { upperArmL: { z: s }, upperArmR: { z: -s } } };
        },
    },
    cheer: {
        pose: 'cheer',
        mask: [...ARMS, ...HEAD],
        rise: 0.35,
        // fists pumped at the sky
        move: (b, w) => {
            const p = 34 * pulse(b, 2.2) * w;
            return { add: { lowerArmL: { x: -p }, lowerArmR: { x: -p } } };
        },
    },
    'come-here': {
        pose: BECKON,
        mask: ARMS,
        rise: 0.4,
        // the forearm and hand curl in and open again
        move: (b, w) => {
            const p = pulse(b, 1.6) * w;
            return { add: { lowerArmR: { x: -24 * p }, handR: { x: -26 * p } } };
        },
    },
    laugh: {
        pose: LAUGH,
        mask: [...ARMS, ...SPINE],
        rise: 0.35,
        // the shoulders shake with each "ha", in bursts
        move: (b, w) => {
            const on = Math.sin(phase(b, 0.6)) > -0.4 ? 1 : 0.2;
            const s = wave(b, 4.5) * w * on;
            return { add: { spine2: { x: 2 * s }, chest: { x: 3 * s }, neck: { x: -2 * s } } };
        },
    },
    cry: {
        pose: 'crying',
        mask: [...ARMS, ...SPINE],
        rise: 0.6,
        // sobs: the chest heaves in a catch of breath, the head sinks with it
        move: (b, w) => {
            const s = pulse(b, 1.4) ** 3 * w;
            return { add: { spine2: { x: 3 * s }, chest: { x: 4 * s }, neck: { x: 2 * s } } };
        },
    },
};

/** Gestures hold their pose; the body under them breathes (the caller adds that). */
export function gesturePose(
    id: PostureId,
    base: Pose,
): ((b: Beat) => { pose: Pose; yaw: number; pitch: number }) | null {
    const g = GESTURES[id];
    const target = g && (typeof g.pose === 'string' ? poseById(g.pose) : g.pose);
    if (!g || !target) return null;
    return (b) => {
        const w = swell(b, g.rise);
        let pose = toward(base, target, w, g.mask);
        const m = g.move?.(b, w) ?? {};
        if (m.add) pose = plus(pose, m.add);
        return { pose, yaw: m.yaw ?? 0, pitch: m.pitch ?? 0 };
    };
}

/** A string of poses, one after another: `null` = the character's own pose for a moment. */
interface Segment {
    from: number;
    pose: Pose | null;
}

const DANCE: readonly Pose[] = ['dance-arms-up', 'disco', 'hip-hop', 'dance-twist']
    .map((id) => poseById(id))
    .filter((p): p is Pose => !!p);

/** gestures held about a second each, sometimes a moment of rest, all back to the own pose before the end */
function schedule(
    poses: readonly Pose[],
    b: Beat,
    hold: [number, number],
    rest: number,
): Segment[] {
    // its own stream: the face uses the same seed for blinks and words
    const r = seeded(((b.seed ?? 1) ^ 0x2545f491) >>> 0);
    const out: Segment[] = [{ from: 0, pose: null }];
    let t = r.range(0.1, 0.35);
    let last: Pose | null = null;
    while (t < b.seconds - 0.9) {
        let p = r.pick(poses);
        if (p === last) p = r.pick(poses);
        last = p;
        out.push({ from: t, pose: p });
        t += r.range(hold[0], hold[1]);
        if (r.chance(rest) && t < b.seconds - 1.2) {
            out.push({ from: t, pose: null });
            t += r.range(0.3, 0.6);
        }
    }
    out.push({ from: Math.min(t, b.seconds - 0.5), pose: null });
    return out;
}

/** the pose a moment `t` into a string of poses, moving from each one to the next over `blend` seconds */
function along(segs: Segment[], base: Pose, t: number, blend: number, mask: JointId[]): Pose {
    let k = 0;
    while (k + 1 < segs.length && segs[k + 1].from <= t) k++;
    const at = (s: Segment) => (s.pose ? toward(base, s.pose, 1, mask) : base);
    if (k === 0) return base;
    const w = EASES.settle(Math.min(1, (t - segs[k].from) / blend));
    const to = segs[k].pose;
    return toward(at(segs[k - 1]), to ?? base, w, mask);
}

/** Talking with the hands: open palms, counting, explaining with one hand then the other, on the beat of the words. */
export function talkPose(base: Pose, b: Beat): { pose: Pose; pitch: number } {
    const segs = schedule(TALK, b, [0.9, 1.5], 0.35);
    let pose = along(segs, base, clock(b), 0.3, ARMS);
    // the hands beat with the words, the head with them
    const s = wave(b, 2.4);
    pose = plus(pose, { lowerArmL: { x: -4 * s }, lowerArmR: { x: 4 * s } });
    return { pose, pitch: 2.5 * s };
}

/** Dancing: arms and upper body through dance moves on the beat, knees bouncing, hips swaying. */
export function dancePose(base: Pose, b: Beat): Pose {
    const segs = schedule(DANCE, b, [0.95, 1.05], 0);
    let pose = along(segs, base, clock(b), 0.2, [...ARMS, ...SPINE]);
    const w = swell(b, 0.3);
    const d: Add = {};
    kneeDip(d, pulse(b, 2) * w, 10);
    pose = plus(pose, d);
    const roll = 4 * wave(b, 1) * w;
    return { ...pose, rootRotation: { ...pose.rootRotation, roll: pose.rootRotation.roll + roll } };
}
