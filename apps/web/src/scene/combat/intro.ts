import { hashId } from '@/character/acting/act';
import { sequenceTrack, type ActingStep } from '@/character/acting/sequence';
import { DEFAULT_ACTING, type Acting } from '@/character/acting/types';
import { apply, rotY } from '@/character/rig/math';
import { blendPoses } from '@/character/rig/poseOps';
import type { Pose } from '@/character/schema/types';
import type { SceneActor } from '../schema/types';

/**
 * What the fighters do before the first exchange (docs/COMBAT_PACK.md §10.6): walk in from further apart, bow, or
 * both, ending exactly where and how the fight starts. Pure and seeded.
 */
export type FightIntro = 'walk' | 'bow' | 'walk-bow';

const STEPS: Record<FightIntro, ActingStep[]> = {
    walk: [{ posture: 'walk', seconds: 2 }],
    bow: [{ posture: 'bow', seconds: 2 }],
    'walk-bow': [
        { posture: 'walk', seconds: 2 },
        { posture: 'bow', seconds: 2 },
    ],
};
/** seconds the last pose takes to become the fight's first */
const SETTLE = 0.4;

export const introSeconds = (intro: FightIntro) =>
    (STEPS[intro] ?? []).reduce((sum, s) => sum + s.seconds, 0);

export interface Stand {
    x: number;
    z: number;
    facing: number;
}

/** `n` drawings of one fighter coming to `at`, in pose `ready` by the last one. */
export function introTrack(
    actor: SceneActor,
    at: Stand,
    ready: Pose,
    intro: FightIntro,
    n: number,
): (Stand & { pose: Pose })[] {
    const seconds = introSeconds(intro);
    const clip: Acting = { ...DEFAULT_ACTING, mouth: 'still', seconds };
    const track = sequenceTrack(actor.character, clip, STEPS[intro], n, seconds, hashId(actor.id));
    const settle = Math.max(1, Math.round((SETTLE * n) / seconds));
    const [endX, endZ] = track.went?.[n - 1] ?? [0, 0];
    return track.body.map((moved, i) => {
        const [x, z] = track.went?.[i] ?? [0, 0];
        const w = apply(rotY(at.facing), [x - endX, 0, z - endZ]);
        const k = Math.max(0, (i - (n - 1 - settle)) / settle);
        return {
            x: at.x + w[0],
            z: at.z + w[2],
            facing: at.facing,
            pose: k > 0 ? blendPoses(moved.pose, ready, k) : moved.pose,
        };
    });
}
