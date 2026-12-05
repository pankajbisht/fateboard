import type { Euler, JointId, Pose } from '../schema/types';
import { solveFK } from './fk';
import { clampJoint } from './limits';
import { dist, type V3 } from './math';
import type { Skeleton } from './skeleton';

/**
 * Posing by the hands and feet (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"): a dragged hand or
 * foot bends its arm or leg to reach a point, and pinned ones stay where they were while the rest of the body moves.
 * Points are world cm before grounding (`render/poseHandles.ts` turns the stage's points into them).
 */
export type LimbEnd = 'handL' | 'handR' | 'footL' | 'footR';
export const LIMB_ENDS: readonly LimbEnd[] = ['handL', 'handR', 'footL', 'footR'];

/** Hands and feet held in place (world cm, before grounding). */
export type Pins = Partial<Record<LimbEnd, V3>>;

const CHAIN: Record<LimbEnd, [JointId, JointId]> = {
    handL: ['upperArmL', 'lowerArmL'],
    handR: ['upperArmR', 'lowerArmR'],
    footL: ['upperLegL', 'lowerLegL'],
    footR: ['upperLegR', 'lowerLegR'],
};

const ZERO: Euler = { x: 0, y: 0, z: 0 };
const neat = (e: Euler): Euler => ({
    x: Math.round(e.x * 100) / 100,
    y: Math.round(e.y * 100) / 100,
    z: Math.round(e.z * 100) / 100,
});

/** Where a hand or foot is for `pose` (world cm, before grounding). */
export const endAt = (skel: Skeleton, pose: Pose, end: LimbEnd): V3 => solveFK(skel, pose).pos[end];

/**
 * The limb of `end` turned (upper joint) and bent (lower joint) so the end gets as close to `target` as the joint
 * limits allow. It starts from how the limb is now and takes small steps (coordinate descent), so a drag moves the
 * limb smoothly instead of jumping to another way of reaching the same point.
 */
export function reachEnd(skel: Skeleton, pose: Pose, end: LimbEnd, target: V3): Pose {
    const [upperId, lowerId] = CHAIN[end];
    const at = (u: Euler, l: Euler): Pose => ({
        ...pose,
        joints: { ...pose.joints, [upperId]: u, [lowerId]: l },
    });
    const cost = (u: Euler, l: Euler) => dist(solveFK(skel, at(u, l)).pos[end], target);
    const descend = (u: Euler, l: Euler) => {
        let c = cost(u, l);
        for (let step = 16; step >= 0.25 && c > 0.05; step /= 2)
            for (let round = 0; round < 30; round++) {
                let moved = false;
                for (const axis of ['x', 'y', 'z', 'bend'] as const)
                    for (const d of [step, -step]) {
                        const nu =
                            axis === 'bend'
                                ? u
                                : clampJoint(upperId, { ...u, [axis]: u[axis] + d });
                        const nl = axis === 'bend' ? clampJoint(lowerId, { ...l, x: l.x + d }) : l;
                        const nc = cost(nu, nl);
                        if (nc < c - 1e-9) {
                            u = nu;
                            l = nl;
                            c = nc;
                            moved = true;
                        }
                    }
                if (!moved) break;
            }
        return { u, l, c };
    };
    const u0 = clampJoint(upperId, pose.joints[upperId] ?? ZERO);
    const l0 = clampJoint(lowerId, pose.joints[lowerId] ?? ZERO);
    let best = descend(u0, l0);
    // stuck (a nearly straight elbow or knee cannot start to bend): try again from bent ones, keep the closest
    for (const bend of RETRY_BENDS) {
        if (best.c <= RETRY_ABOVE) break;
        const tried = descend(u0, clampJoint(lowerId, { ...l0, x: bend }));
        if (tried.c < best.c) best = tried;
    }
    return at(neat(best.u), neat(best.l));
}

/** cm: a limb that ends further than this from its target tries the bent starts below */
const RETRY_ABOVE = 0.5;
/** lower-joint bends (degrees, both ways: elbows bend one way, knees the other; limits clamp the wrong one) */
const RETRY_BENDS = [-30, 30, -70, 70, -110, 110];

/** Pinned hands and feet (except `skip`) reach back to their pins. */
export function keepPins(skel: Skeleton, pose: Pose, pins: Pins, skip?: LimbEnd): Pose {
    let p = pose;
    for (const end of LIMB_ENDS) {
        const pin = pins[end];
        if (pin && end !== skip) p = reachEnd(skel, p, end, pin);
    }
    return p;
}

/**
 * A hand or foot dragged to `target`. A lifted foot cannot be stood on: the character then stands on the other
 * one (otherwise grounding would put the dragged foot back on the floor).
 */
export function dragEnd(skel: Skeleton, pose: Pose, end: LimbEnd, target: V3, pins: Pins): Pose {
    let p = pose;
    if (end === 'footL' && (p.ground === 'both' || p.ground === 'left'))
        p = { ...p, ground: 'right' };
    if (end === 'footR' && (p.ground === 'both' || p.ground === 'right'))
        p = { ...p, ground: 'left' };
    return keepPins(skel, reachEnd(skel, p, end, target), pins, end);
}

/** A joint turned to `e` (inside its limits); pinned hands and feet stay put. */
export function turnJoint(skel: Skeleton, pose: Pose, j: JointId, e: Euler, pins: Pins): Pose {
    const p = { ...pose, joints: { ...pose.joints, [j]: neat(clampJoint(j, e)) } };
    // the turned joint wins over a pin on its own limb
    const own = (Object.keys(CHAIN) as LimbEnd[]).find((end) => CHAIN[end].includes(j));
    return keepPins(skel, p, pins, own);
}
