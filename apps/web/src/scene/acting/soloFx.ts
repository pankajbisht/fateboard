import { strikeAt } from '@/character/acting/fightMoves';
import type { Beat } from '@/character/acting/beat';
import type { Acting } from '@/character/acting/types';
import { solveFK } from '@/character/rig/fk';
import { ground } from '@/character/rig/grounding';
import type { V3 } from '@/character/rig/math';
import { buildSkeleton } from '@/character/rig/skeleton';
import type { Body } from '@/character/schema/types';
import type { P2 } from '../camera/projection';
import { impactShapes, type FxShape } from '../fx/impact';

/**
 * Motion lines for a lone fighter's combo (docs/COMBAT_PACK.md §10.2): there is no opponent, so each strike shows
 * only its travel (a smear along the limb's path and speed lines), on the drawing at full stretch and the one
 * before. `toFrame` takes a point in the fighter's rig to frame pixels (null: behind the camera).
 */
export function soloFx(
    body: Body,
    acting: Acting,
    beat: Beat,
    toFrame: (p: V3) => P2 | null,
    frameH: number,
): FxShape[] {
    const combo = acting.posture === 'combo' ? acting.combo : undefined;
    const strike = combo?.effects ? strikeAt(body, combo, beat) : null;
    if (!strike) return [];
    const skel = buildSkeleton(body);
    const trail = strike.poses
        .map((pose) => toFrame(ground(skel, solveFK(skel, pose), pose.ground).pos[strike.joint]))
        .filter((p): p is P2 => p !== null);
    const at = trail[trail.length - 1];
    if (!at) return [];
    const from = trail[0];
    return impactShapes({
        k: strike.k,
        at,
        angle: Math.atan2(at[1] - from[1], at[0] - from[0]),
        trail,
        frameH,
        intensity: 'normal',
        contact: 'miss',
        seed: strike.index + 1,
    }).map((s) => ({ ...s, key: `solo-${s.key}` }));
}
