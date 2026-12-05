import { EASES } from '@/character/combat/ease';
import { wrapDeg } from '@/character/rig/math';
import type { Euler, JointId, Pose } from '@/character/schema/types';

/**
 * Timing and pose helpers shared by the body motions of an acting clip (docs/COMBAT_PACK.md §10): where a frame is
 * in the clip and in a motion's loops, and small pose operations (add angles, blend some joints toward a pose).
 */
export interface Beat {
    /** frame i of n drawings over `seconds` */
    i: number;
    n: number;
    seconds: number;
    /** where in its loops this character starts (0..1 of a clip), so a group does not breathe in step */
    lag?: number;
    /** per character: which gestures, which punches, in what order */
    seed?: number;
    /** walking or running across a scene: start from standing and come to a stop by the last frame */
    ramp?: boolean;
}

export type Add = Partial<Record<JointId, Partial<Euler>>>;

export const TAU = Math.PI * 2;
/** whole cycles at about `hz` over the clip (at least one), so a loop's last frame leads into its first */
export const cycles = (b: Beat, hz: number) => Math.max(1, Math.round(b.seconds * hz));
/** 0..1 within the current cycle of a loop at about `hz` */
export const cyclePos = (b: Beat, hz: number) => {
    const u = cycles(b, hz) * (b.i / b.n + (b.lag ?? 0));
    return u - Math.floor(u);
};
export const phase = (b: Beat, hz: number) => TAU * cycles(b, hz) * (b.i / b.n + (b.lag ?? 0));
/** −1..1, 0 at the start */
export const wave = (b: Beat, hz: number) => Math.sin(phase(b, hz));
/** 0..1, 0 at the start */
export const pulse = (b: Beat, hz: number) => 0.5 - 0.5 * Math.cos(phase(b, hz));
/** 0 on the first frame … 1 on the last */
export const along = (b: Beat) => (b.n > 1 ? b.i / (b.n - 1) : 0);
/** seconds since the clip started */
export const clock = (b: Beat) => (b.i / b.n) * b.seconds;
/** in over `rise` seconds, held, out over the same by the last frame (at most 40 % of the clip each way) */
export function swell(b: Beat, rise: number) {
    const r = Math.min(0.4, rise / b.seconds);
    const u = along(b);
    return EASES.settle(Math.min(1, u / r, (1 - u) / r));
}

export const ARM_L: JointId[] = ['shoulderL', 'upperArmL', 'lowerArmL', 'handL'];
export const ARM_R: JointId[] = ['shoulderR', 'upperArmR', 'lowerArmR', 'handR'];
export const ARMS: JointId[] = [...ARM_L, ...ARM_R];
export const SPINE: JointId[] = ['spine1', 'spine2', 'chest', 'neck', 'head'];
export const LEGS: JointId[] = [
    'upperLegL',
    'lowerLegL',
    'footL',
    'upperLegR',
    'lowerLegR',
    'footR',
];

const ZERO: Euler = { x: 0, y: 0, z: 0 };

/** `p` with the masked joints (and their hands' shapes, from half way) moved `w` of the way to `to` */
export function toward(p: Pose, to: Pose, w: number, mask: JointId[]): Pose {
    const joints = { ...p.joints };
    for (const j of mask) {
        const a = p.joints[j] ?? ZERO;
        const b = to.joints[j] ?? ZERO;
        joints[j] = {
            x: a.x + wrapDeg(b.x - a.x) * w,
            y: a.y + wrapDeg(b.y - a.y) * w,
            z: a.z + wrapDeg(b.z - a.z) * w,
        };
    }
    const late = w >= 0.5;
    return {
        ...p,
        joints,
        handShapeL: late && mask.includes('handL') ? to.handShapeL : p.handShapeL,
        handShapeR: late && mask.includes('handR') ? to.handShapeR : p.handShapeR,
    };
}

/** `p` with angles added to some joints */
export function plus(p: Pose, d: Add): Pose {
    const joints = { ...p.joints };
    for (const [j, e] of Object.entries(d) as [JointId, Partial<Euler>][]) {
        const a = joints[j] ?? ZERO;
        joints[j] = { x: a.x + (e.x ?? 0), y: a.y + (e.y ?? 0), z: a.z + (e.z ?? 0) };
    }
    return { ...p, joints };
}

/** Knees dip by `k` (0..1 of a small bounce) with the feet kept flat: lift and knee bend cancel at the ankle. */
export function kneeDip(d: Add, k: number, depth = 9) {
    for (const s of ['L', 'R'] as const) {
        d[`upperLeg${s}`] = { ...d[`upperLeg${s}`], x: (d[`upperLeg${s}`]?.x ?? 0) - depth * k };
        d[`lowerLeg${s}`] = {
            ...d[`lowerLeg${s}`],
            x: (d[`lowerLeg${s}`]?.x ?? 0) + 2 * depth * k,
        };
        d[`foot${s}`] = { ...d[`foot${s}`], x: (d[`foot${s}`]?.x ?? 0) - depth * k };
    }
}

/**
 * A smooth curve through keys `[at, value]` (at 0..1, sorted). Monotone cubic (no overshoot past a key: a held
 * value stays held). `loop` joins the last key to the first, for cycles.
 */
export function curve(
    keys: readonly (readonly [number, number])[],
    u: number,
    loop = true,
): number {
    const n = keys.length;
    if (n === 1) return keys[0][1];
    let x = u;
    if (loop) x = u - Math.floor(u);
    else if (x <= keys[0][0]) return keys[0][1];
    else if (x >= keys[n - 1][0]) return keys[n - 1][1];
    const at = (j: number): [number, number] => {
        if (!loop) {
            const k = Math.max(0, Math.min(n - 1, j));
            return [keys[k][0], keys[k][1]];
        }
        const m = ((j % n) + n) % n;
        return [keys[m][0] + Math.floor(j / n), keys[m][1]];
    };
    let k = loop ? -1 : 0;
    for (let j = 0; j < n; j++) if (keys[j][0] <= x) k = j;
    const [t0, v0] = at(k - 1);
    const [t1, v1] = at(k);
    const [t2, v2] = at(k + 1);
    const [t3, v3] = at(k + 2);
    const h = t2 - t1;
    if (h <= 0) return v1;
    const slope = (a: number, va: number, b: number, vb: number) =>
        b > a ? (vb - va) / (b - a) : 0;
    const d0 = slope(t0, v0, t1, v1);
    const d1 = slope(t1, v1, t2, v2);
    const d2 = slope(t2, v2, t3, v3);
    // Fritsch–Butland tangents: zero where the curve turns, so it never swings past a key
    const tan = (a: number, b: number, ha: number, hb: number) =>
        a * b <= 0 ? 0 : (3 * (ha + hb)) / ((2 * hb + ha) / a + (hb + 2 * ha) / b);
    const m1 = tan(d0, d1, t1 - t0, h);
    const m2 = tan(d1, d2, h, t3 - t2);
    const s = (x - t1) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
        (2 * s3 - 3 * s2 + 1) * v1 +
        (s3 - 2 * s2 + s) * h * m1 +
        (-2 * s3 + 3 * s2) * v2 +
        (s3 - s2) * h * m2
    );
}
