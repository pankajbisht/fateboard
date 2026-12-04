import { pose as dsl, type PoseSpec } from '@/character/data/poseDsl';
import type { Ground, HandShape, Pose } from '@/character/schema/types';
import { TAU, curve, cyclePos, swell, type Beat } from './beat';

/**
 * Walking, running, sneaking, marching and jumping (docs/COMBAT_PACK.md §10): whole-body cycles written in body terms
 * (data/poseDsl.ts), one curve per joint over a cycle (two steps), shaped on human gait data: the heel strikes with
 * the toes up, the foot rolls flat, the heel peels off and the toes push off; the swinging knee folds, then reaches
 * forward. The foot on the floor is grounded (rig/grounding.ts) so the body rises and falls over it by itself;
 * between two feet both are planted, and a runner leaves the floor between strides. `foot` names the planted foot so
 * a scene can move the body over the floor without the foot sliding (`travel.ts`).
 */
type Keys = readonly (readonly [number, number])[];
/** keys from a flat list: at, value, at, value … */
const k = (...xs: number[]): Keys => xs.flatMap((x, i) => (i % 2 ? [] : [[x, xs[i + 1]] as const]));

/** A frame of a body motion: the pose, how high it flies (cm under the lowest foot, else grounded), the planted foot. */
export interface Moved {
    pose: Pose;
    lift: number | null;
    foot: 'L' | 'R' | null;
}

interface Gait {
    /** cycles (two steps) a second */
    hz: number;
    /** hip (forward +), knee bend, foot angle to the floor (toes down +), per leg; 0 = its foot strikes */
    hip: Keys;
    knee: Keys;
    foot: Keys;
    /** share of a cycle each foot is on the floor; below one half, the body flies between strides */
    stance: number;
    /**
     * where in its cycle a walk across a scene sets off: the phase at which the stride (and the crouch) can grow and
     * shrink under the planted foot with the least give (measured: under 1 cm a frame on 2–8 s clips)
     */
    start: number;
    /** highest point of a flight, cm */
    hop: number;
    /** arm raise = mid − swing·cos (it swings against its own side's leg) */
    arm: { mid: number; swing: number; bend: number; spread: number };
    /** whole-body lean forward, spine bend, shoulder counter-turn, hip turn, hip drop (degrees) */
    lean: number;
    bend: number;
    twist: number;
    yaw: number;
    roll: number;
    /** legs apart (degrees) */
    spread: number;
    hands: HandShape;
}

export const GAITS: Record<'walk' | 'run' | 'sneak' | 'march', Gait> = {
    walk: {
        hz: 0.9,
        hip: k(0, 22, 0.12, 19, 0.5, -13, 0.6, -9, 0.75, 13, 0.88, 26),
        knee: k(0, 3, 0.14, 15, 0.38, 4, 0.5, 9, 0.62, 36, 0.72, 56, 0.86, 20, 0.96, 2),
        foot: k(0, -14, 0.08, 0, 0.42, 0, 0.52, 9, 0.62, 26, 0.72, 6, 0.85, -6, 0.95, -14),
        stance: 0.6,
        start: 0.2,
        hop: 0,
        arm: { mid: 3, swing: 18, bend: 16, spread: 2 },
        lean: 2,
        bend: 2,
        twist: 8,
        yaw: 4,
        roll: 1.5,
        spread: 1,
        hands: 'relaxed',
    },
    run: {
        hz: 1.4,
        hip: k(0, 26, 0.16, 10, 0.36, -20, 0.48, -10, 0.64, 30, 0.8, 52, 0.93, 36),
        knee: k(0, 20, 0.14, 40, 0.36, 16, 0.5, 75, 0.64, 108, 0.8, 82, 0.92, 30),
        foot: k(0, -4, 0.06, 0, 0.24, 6, 0.36, 34, 0.5, 26, 0.7, 4, 0.88, -6),
        stance: 0.34,
        start: 0.25,
        hop: 10,
        arm: { mid: 8, swing: 42, bend: 92, spread: 4 },
        lean: 8,
        bend: 6,
        twist: 12,
        yaw: 6,
        roll: 0,
        spread: 1,
        hands: 'fist',
    },
    sneak: {
        hz: 0.55,
        hip: k(0, 36, 0.15, 30, 0.55, 4, 0.65, 6, 0.8, 38, 0.9, 42),
        knee: k(0, 30, 0.2, 36, 0.5, 28, 0.65, 46, 0.78, 72, 0.92, 42),
        foot: k(0, 14, 0.1, 6, 0.5, 8, 0.62, 22, 0.75, 24, 0.9, 18),
        stance: 0.65,
        start: 0.25,
        hop: 0,
        arm: { mid: 24, swing: 8, bend: 62, spread: 8 },
        lean: 4,
        bend: 20,
        twist: 4,
        yaw: 2,
        roll: 0,
        spread: 5,
        hands: 'open',
    },
    march: {
        hz: 0.95,
        hip: k(0, 10, 0.5, -12, 0.6, -6, 0.74, 45, 0.82, 58, 0.92, 30),
        knee: k(0, 2, 0.4, 2, 0.55, 8, 0.66, 48, 0.78, 80, 0.88, 50, 0.96, 6),
        foot: k(0, 0, 0.45, 0, 0.55, 10, 0.64, 16, 0.8, 18, 0.93, 4),
        stance: 0.6,
        start: 0,
        hop: 0,
        arm: { mid: 8, swing: 38, bend: 12, spread: 2 },
        lean: 0,
        bend: -3,
        twist: 0,
        yaw: 0,
        roll: 0,
        spread: 1,
        hands: 'fist',
    },
};

export type GaitId = keyof typeof GAITS;

const frac = (u: number) => u - Math.floor(u);

/**
 * What the own pose keeps: where the head looks (a look at someone stays on while walking). Not its turn: a relaxed
 * stance stands a little turned, and a walker that kept it would walk off at that angle instead of the way it faces.
 */
const keep = (base: Pose, p: Pose): Pose => ({ ...p, headLook: base.headLook });

/**
 * Frame `b` of a walk, run, sneak or march. On the spot it loops (whole cycles, the last frame leads into the first);
 * with `b.ramp` (across a scene) it starts from standing and comes to a stop by the last frame.
 */
export function gaitPose(id: GaitId, base: Pose, b: Beat): Moved {
    const g = GAITS[id];
    const amp = b.ramp ? swell(b, 0.7) : 1;
    const uL = frac(cyclePos(b, g.hz) + (b.ramp ? g.start : 0));
    const uR = frac(uL + 0.5);
    const lean = g.lean * amp;
    const leg = (u: number) => {
        const hip = curve(g.hip, u) * amp;
        const bend = curve(g.knee, u) * amp;
        // the lean turns the legs back with the body: the hip adds it so each leg keeps its angle to the floor
        return {
            lift: hip + lean,
            bend,
            point: hip - bend + curve(g.foot, u) * amp,
            spread: g.spread,
        };
    };
    const c = Math.cos(TAU * uL);
    const arm = (side: 1 | -1) => ({
        raise: (g.arm.mid - side * g.arm.swing * c) * amp,
        bend: 8 + (g.arm.bend - 8) * amp,
        spread: g.arm.spread * amp,
    });
    const spec: PoseSpec = {
        root: {
            pitch: lean,
            yaw: -g.yaw * c * amp,
            roll: g.roll * Math.sin(TAU * uL) * amp,
        },
        spine: { bend: g.bend * amp, twist: g.twist * c * amp },
        // the eyes stay on the way ahead
        head: { nod: -(g.lean + g.bend) * 0.8 * amp },
        legL: leg(uL),
        legR: leg(uR),
        armL: arm(1),
        armR: arm(-1),
        hands: amp > 0.5 ? [g.hands, g.hands] : ['relaxed', 'relaxed'],
    };
    const inL = uL < g.stance;
    const inR = uR < g.stance;
    let ground: Ground = 'both';
    let foot: Moved['foot'] = uL <= uR ? 'L' : 'R';
    let lift: number | null = null;
    if (inL !== inR) {
        ground = inL ? 'left' : 'right';
        foot = inL ? 'L' : 'R';
    } else if (!inL) {
        // in the air between strides: up from the toe that pushed off, down onto the heel that lands
        const t = (frac(uL - g.stance) % 0.5) / (0.5 - g.stance);
        lift = 4 * g.hop * amp * t * (1 - t);
        ground = 'air';
        foot = null;
    }
    const p = dsl('acting-clip', 'Acting clip', 'acting', [], { ...spec, ground });
    return { pose: keep(base, p), lift, foot };
}

const JUMP = {
    hip: k(0, 0, 0.14, 0, 0.32, 46, 0.42, -4, 0.54, 34, 0.66, 22, 0.76, 44, 0.9, 4),
    knee: k(0, 2, 0.14, 2, 0.32, 80, 0.42, 4, 0.54, 46, 0.66, 30, 0.76, 76, 0.9, 6),
    foot: k(0, 0, 0.32, 0, 0.42, 42, 0.54, 24, 0.68, 18, 0.74, 0),
    bend: k(0, 0, 0.14, 0, 0.32, 32, 0.42, -8, 0.56, 6, 0.76, 26, 0.9, 2),
    raise: k(0, 0, 0.14, 4, 0.3, -50, 0.44, 160, 0.6, 150, 0.72, 60, 0.8, -10, 0.92, 0),
    elbow: k(0, 8, 0.3, 20, 0.44, 10, 0.72, 30, 0.9, 8),
};
/** off the floor between these points of a jump, this high (cm) at the top */
const AIR = [0.43, 0.71] as const;
const JUMP_HEIGHT = 38;

/** Jumping on the spot: crouch, swing the arms up and spring, tuck in the air, land soft and stand. */
export function jumpPose(base: Pose, b: Beat): Moved {
    const u = cyclePos(b, 0.7);
    const hip = curve(JUMP.hip, u);
    const bend = curve(JUMP.knee, u);
    const spine = curve(JUMP.bend, u);
    const raise = curve(JUMP.raise, u);
    const air = u > AIR[0] && u < AIR[1];
    const legs = { lift: hip, bend, point: hip - bend + curve(JUMP.foot, u), spread: 4 };
    const arms = { raise, spread: 12, bend: curve(JUMP.elbow, u) };
    const p = dsl('acting-clip', 'Acting clip', 'acting', [], {
        spine: { bend: spine },
        head: { nod: -spine * 0.7 },
        legL: legs,
        legR: legs,
        armL: arms,
        armR: arms,
        hands: air ? ['open', 'open'] : ['relaxed', 'relaxed'],
        ground: air ? 'air' : 'both',
    });
    const t = (u - AIR[0]) / (AIR[1] - AIR[0]);
    return { pose: keep(base, p), lift: air ? 4 * JUMP_HEIGHT * t * (1 - t) : null, foot: null };
}
