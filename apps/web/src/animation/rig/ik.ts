/**
 * Inverse kinematics for cut-out rigs (ROADMAP F4 item 9d): pure geometry on joint positions. Rotations are
 * radians, counter-clockwise in screen terms (y down, so positive turns clockwise on screen, like Fabric angles).
 */
export type Pt = readonly [number, number];

const sub = (a: Pt, b: Pt): [number, number] => [a[0] - b[0], a[1] - b[1]];
const dirOf = (v: Pt) => Math.atan2(v[1], v[0]);
const len = (v: Pt) => Math.hypot(v[0], v[1]);
/** The smallest turn from angle a to angle b. */
export const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** One bone: how far to turn about `root` so that `end` points at `target`. */
export function aimOne(root: Pt, end: Pt, target: Pt): number {
    if (len(sub(end, root)) < 1e-9 || len(sub(target, root)) < 1e-9) return 0;
    return turn(dirOf(sub(end, root)), dirOf(sub(target, root)));
}

/**
 * Two bones (root → mid → end): turns of the root bone and of the mid bone (both world turns) so that `end`
 * reaches `target`, or gets as close as the two lengths allow. The elbow keeps bending the side it bends now
 * (straight: the positive side).
 */
export function solveTwoBone(
    root: Pt,
    mid: Pt,
    end: Pt,
    target: Pt,
): { root: number; mid: number; elbow: [number, number]; reach: [number, number] } {
    const l1 = len(sub(mid, root));
    const l2 = len(sub(end, mid));
    const toT = sub(target, root);
    const dist = len(toT);
    if (l1 < 1e-9 || l2 < 1e-9 || dist < 1e-9)
        return { root: 0, mid: 0, elbow: [mid[0], mid[1]], reach: [end[0], end[1]] };
    const d = Math.min(l1 + l2 - 1e-6, Math.max(Math.abs(l1 - l2) + 1e-6, dist));
    const a = sub(mid, root);
    const b = sub(end, mid);
    const cross = a[0] * b[1] - a[1] * b[0];
    const side = cross < 0 ? -1 : 1;
    // law of cosines: the angle at the root between the target line and the upper bone
    const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const alpha = Math.acos(Math.max(-1, Math.min(1, cosA)));
    const base = dirOf(toT);
    const upper = base - side * alpha;
    const elbow: [number, number] = [
        root[0] + l1 * Math.cos(upper),
        root[1] + l1 * Math.sin(upper),
    ];
    const reachPt: [number, number] = [
        root[0] + (toT[0] / dist) * d,
        root[1] + (toT[1] / dist) * d,
    ];
    return {
        root: turn(dirOf(a), upper),
        mid: turn(dirOf(b), dirOf(sub(reachPt, elbow))),
        elbow,
        reach: reachPt,
    };
}
