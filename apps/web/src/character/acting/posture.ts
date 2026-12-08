import { EASES } from '@/character/combat/ease';
import type { Body, Pose } from '@/character/schema/types';
import { along, kneeDip, plus, pulse, swell, wave, type Add, type Beat } from './beat';
import { fightPose, isFight } from './fightMoves';
import { gaitPose, jumpPose, type GaitId, type Moved } from './gait';
import { dancePose, gesturePose, talkPose } from './gestures';
import type { SoloCombo } from './soloCombo';
import type { PostureId } from './types';

export type { Beat } from './beat';

/**
 * The body channel of an acting clip (docs/COMBAT_PACK.md "Acting clips"). Small moves go on top of whatever pose
 * the character holds (standing, sitting, a pose from the library), so they work on anyone: loops (breathe, shift
 * weight, nod, bounce) run whole cycles and end where they start; gestures (`gestures.ts`) blend only the joints
 * they need toward a library pose, hold and come back by the last frame. Every one of those breathes underneath.
 * Moving (`gait.ts`: walk, run, sneak, march, jump) and fighting (`fightMoves.ts`) move the whole body. Angles follow
 * the pose DSL (data/poseDsl.ts): spine x + = bend forward.
 */

/** look left, hold, look right, hold, back to the front (yaw in degrees, + = the character's left) */
function lookAround(b: Beat) {
    const keys: [number, number][] = [
        [0, 0],
        [0.15, 35],
        [0.4, 35],
        [0.6, -35],
        [0.85, -35],
        [1, 0],
    ];
    const u = along(b);
    for (let k = 1; k < keys.length; k++) {
        const [u0, y0] = keys[k - 1];
        const [u1, y1] = keys[k];
        if (u <= u1) return y0 + (y1 - y0) * EASES.settle((u - u0) / (u1 - u0));
    }
    return 0;
}

const GAITS: readonly PostureId[] = ['walk', 'run', 'sneak', 'march'];
const still = (pose: Pose): Moved => ({ pose, lift: null, foot: null });

/** The pose of frame `b` for this body motion, from the character's own pose and body. */
export function posturePose(
    id: PostureId,
    base: Pose,
    b: Beat,
    body: Body,
    combo?: SoloCombo,
): Moved {
    if (id === 'still') return still(base);
    if (GAITS.includes(id)) return gaitPose(id as GaitId, base, b);
    if (id === 'jump') return jumpPose(base, b);
    if (isFight(id)) return still(fightPose(id, base, body, b, combo));
    let p = base;
    let yaw = 0;
    let pitch = 0;
    let roll = 0;
    const gesture = gesturePose(id, base);
    if (gesture) {
        const g = gesture(b);
        p = g.pose;
        yaw = g.yaw;
        pitch = g.pitch;
    } else if (id === 'talk-hands') {
        const t = talkPose(base, b);
        p = t.pose;
        pitch = t.pitch;
    } else if (id === 'dance') p = dancePose(base, b);
    // a breath about every 3.5 s: the chest lifts, the head stays level
    const br = pulse(b, 0.3);
    const d: Add = { spine2: { x: -1.5 * br }, chest: { x: -2.5 * br }, neck: { x: 2 * br } };
    if (id === 'sway') {
        // the hips tip onto one leg and back, the upper body leans against it, the head stays upright
        const s = wave(b, 0.25);
        roll = 3 * s;
        d.spine1 = { z: 1.5 * s };
        d.spine2 = { ...d.spine2, z: 1.75 * s };
        d.chest = { ...d.chest, z: 1.75 * s };
        d.head = { z: -1.2 * s };
    } else if (id === 'nod') pitch = -12 * pulse(b, 1.2);
    else if (id === 'shake') yaw = 18 * wave(b, 1.8) * swell(b, 0.3);
    else if (id === 'look-around') yaw = lookAround(b);
    else if (id === 'bounce') {
        // knees dip and spring on the spot; the feet stay flat (lift and knee bend cancel at the ankle)
        const k = pulse(b, 2);
        kneeDip(d, k);
        d.spine1 = { x: 3 * k };
    }
    const out = plus(p, d);
    return still({
        ...out,
        rootRotation: { ...out.rootRotation, roll: out.rootRotation.roll + roll },
        headLook: { yaw: out.headLook.yaw + yaw, pitch: out.headLook.pitch + pitch },
    });
}
