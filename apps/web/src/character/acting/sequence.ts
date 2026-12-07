import { blendPoses } from '@/character/rig/poseOps';
import type { Character } from '@/character/schema/types';
import { seeded } from '@fateboard/core/random';
import { actPose, skeletonOf } from './act';
import type { Beat } from './beat';
import { faceTracks, type FaceFrame } from './face';
import type { Moved } from './gait';
import { travelOf } from './travel';
import { ACTING_SECONDS, TRAVELS, parseActing, postureDef, type Acting } from './types';
import type { SoloCombo } from './soloCombo';
import type { PostureId } from './types';

/**
 * One character's own list of actions, one after another (docs/COMBAT_PACK.md §10.5): walk in, bow, then a combo.
 * Each step is a body motion with its length; the eyes, hair and (unless the motion has its own) mouth come from the
 * clip. Poses blend over a quarter second where one step hands over to the next.
 */
export interface ActingStep {
    posture: PostureId;
    seconds: number;
    combo?: SoloCombo;
}
export type ActingPlans = Record<string, ActingStep[]>;

export const MAX_STEPS = 6;
const BLEND_SECONDS = 0.25;

export const stepsSeconds = (steps: readonly ActingStep[]) =>
    steps.reduce((sum, s) => sum + s.seconds, 0);

/** A step made from the motion the panel shows. */
export const stepOf = (a: Acting): ActingStep => ({
    posture: a.posture,
    seconds: a.seconds,
    ...(a.posture === 'combo' && a.combo ? { combo: a.combo } : {}),
});

/** Whether one more step still fits in a clip. */
export const stepFits = (steps: readonly ActingStep[], next: ActingStep) =>
    steps.length < MAX_STEPS && stepsSeconds(steps) + next.seconds <= ACTING_SECONDS.max;

/** Saved plans, cleaned: unreadable steps and ones past the clip's length are dropped. */
export function parsePlans(raw: unknown): ActingPlans {
    const out: ActingPlans = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [id, list] of Object.entries(raw)) {
        if (!Array.isArray(list)) continue;
        const steps: ActingStep[] = [];
        for (const x of list) {
            const a = parseActing(x);
            if (a && stepFits(steps, stepOf(a))) steps.push(stepOf(a));
        }
        if (steps.length) out[id] = steps;
    }
    return out;
}

/** What drawing `i` of a sequence is: which motion, and where it is in it. */
export interface Moment {
    acting: Acting;
    beat: Beat;
}

export interface SequenceTrack {
    moments: Moment[];
    body: Moved[];
    face: FaceFrame[];
    /** where the character has walked to by each drawing, in its own frame (cm); null: it never travels */
    went: [number, number][] | null;
}

/**
 * The drawings of a sequence over a clip of `n` drawings and `seconds`. Time left after the last step is spent
 * breathing.
 */
export function sequenceTrack(
    start: Character,
    clip: Acting,
    steps: readonly ActingStep[],
    n: number,
    seconds: number,
    seed: number,
): SequenceTrack {
    const left = seconds - stepsSeconds(steps);
    const all: ActingStep[] =
        left > 0.01 ? [...steps, { posture: 'breathe', seconds: left }] : [...steps];
    const out: SequenceTrack = { moments: [], body: [], face: [], went: null };
    const went: [number, number][] = [];
    let time = 0;
    let at: [number, number] = [0, 0];
    let travelled = false;
    for (const step of all) {
        time += step.seconds;
        const first = out.body.length;
        const m = Math.min(n, Math.round((time / seconds) * n)) - first;
        if (m <= 0) continue;
        const acting: Acting = {
            ...clip,
            posture: step.posture,
            combo: step.combo,
            mouth: postureDef(step.posture).mouth ?? clip.mouth,
            seconds: (m / n) * seconds,
        };
        const travels = TRAVELS.has(step.posture) && clip.across !== false;
        const moments: Moment[] = Array.from({ length: m }, (_, i) => ({
            acting,
            beat: { i, n: m, seconds: acting.seconds, seed, ramp: travels },
        }));
        const body = moments.map((x) => actPose(start, x.acting, x.beat));
        const path = travels ? travelOf(skeletonOf(start.body), body) : null;
        const before = out.body[first - 1]?.pose;
        const blend = Math.round((BLEND_SECONDS * n) / seconds);
        body.forEach((moved, i) => {
            const pose =
                before && i < blend
                    ? blendPoses(before, moved.pose, (i + 1) / (blend + 1))
                    : moved.pose;
            out.body.push({ ...moved, pose });
            went.push([at[0] + (path?.[i][0] ?? 0), at[1] + (path?.[i][1] ?? 0)]);
        });
        out.moments.push(...moments);
        out.face.push(
            ...faceTracks(acting, m, n / seconds, seeded(seed + first), start.face, null),
        );
        if (path) {
            travelled = true;
            at = went[went.length - 1];
        }
    }
    out.went = travelled ? went : null;
    return out;
}
