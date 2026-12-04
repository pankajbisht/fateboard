import { bakeCached, bakeKeys } from '@/character/combat/bake';
import { MOVE_FPS } from '@/character/combat/ease';
import { stanced } from '@/character/combat/mirror';
import { moveById } from '@/character/combat/registry';
import type { CombatMove } from '@/character/combat/types';
import { blendPoses } from '@/character/rig/poseOps';
import type { Body, Pose } from '@/character/schema/types';
import { seeded } from '@fateboard/core/random';
import { clock, kneeDip, plus, swell, type Add, type Beat } from './beat';
import type { PostureId } from './types';

/**
 * Fighting on one's own (docs/COMBAT_PACK.md §10): the combat moves of the fight pack (character/combat), solved on
 * this body so a punch reaches where it should, strung together with the guard in between: shadow boxing, kicks
 * and knees, slipping and weaving. The fighter bounces lightly in the guard between moves, takes the guard from
 * its own pose at the start and drops it again at the end. No opponent, so no freeze on impact.
 */
export type FightId = 'fight-stance' | 'shadow-box' | 'kicks' | 'dodge';

/**
 * The guard is a move whose start key is the plain stance (a strike's own start is its wind-up: the teep's chambered
 * knee, the kick's turned foot), and the moves strung on it.
 */
const SETS: Record<FightId, { guard: string; moves: string[] }> = {
    'fight-stance': { guard: 'cs-jab', moves: [] },
    'shadow-box': {
        guard: 'cs-jab',
        moves: [
            'cs-jab',
            'cs-cross',
            'cs-lead-hook',
            'cs-cross',
            'cs-jab',
            'cs-rear-uppercut',
            'cs-lead-hook',
            'cs-body-hook',
        ],
    },
    kicks: {
        guard: 'cs-front-knee',
        moves: ['cs-kick-leg', 'cs-teep', 'cs-kick-body', 'cs-front-knee', 'cs-kick-head'],
    },
    dodge: {
        guard: 'cs-jab',
        moves: ['cs-slip-left', 'cs-slip-right', 'cs-bob-weave', 'cs-duck', 'cs-parry', 'cs-roll'],
    },
};

export const isFight = (id: PostureId): id is FightId => id in SETS;

/** frames (24 a second) to blend from one move into the next, and back into the guard */
const INTO = 3;
const BACK = 4;

interface Routine {
    frames: Pose[];
    /** 1 where the fighter waits in the guard (it bounces there), easing to 0 into a move */
    guard: number[];
}

/** the routine of each body (a clip asks for the same one every frame) */
const CACHE = new WeakMap<Body, Map<string, Routine>>();

function routine(body: Body, id: FightId, seed: number, seconds: number): Routine {
    const key = `${id}|${seed}|${seconds}`;
    let byKey = CACHE.get(body);
    const hit = byKey?.get(key);
    if (hit) return hit;
    const set = SETS[id];
    const moves = set.moves.map((m) => moveById(m)).filter((m): m is CombatMove => !!m);
    const guardMove = moveById(set.guard);
    const r = seeded((seed ^ 0x6c8e9cf5) >>> 0);
    const total = Math.ceil(seconds * MOVE_FPS) + 1;
    // the last moments are the guard, so the clip can drop it by the end
    const until = total - Math.round(0.45 * MOVE_FPS);
    const frames: Pose[] = [];
    const guard: number[] = [];
    const hold = (p: Pose, n: number) => {
        for (let i = 0; i < n; i++) {
            frames.push(p);
            guard.push(1);
        }
    };
    const bake = (m: CombatMove) => bakeKeys(stanced(m), bakeCached(body, m).keys, 0).frames;
    if (!guardMove) return { frames: [], guard: [] };
    const stance = bake(guardMove)[0];
    hold(stance, Math.round(r.range(0.3, 0.45) * MOVE_FPS));
    let next = r.int(0, moves.length - 1);
    while (moves.length) {
        const m = moves[next % moves.length];
        next += 1;
        const baked = bake(m);
        if (frames.length + INTO + baked.length + BACK > until) break;
        const from = frames[frames.length - 1];
        for (let i = 1; i <= INTO; i++) {
            frames.push(blendPoses(from, baked[0], i / INTO));
            guard.push(1 - i / INTO);
        }
        for (const p of baked) {
            frames.push(p);
            guard.push(0);
        }
        const end = baked[baked.length - 1];
        for (let i = 1; i <= BACK; i++) {
            frames.push(blendPoses(end, stance, i / BACK));
            guard.push(i / BACK);
        }
        // a beat in the guard; now and then two moves run together
        if (!r.chance(0.3)) hold(stance, Math.round(r.range(0.15, 0.4) * MOVE_FPS));
    }
    hold(stance, Math.max(0, total - frames.length));
    const out = { frames, guard };
    if (!byKey) {
        byKey = new Map();
        CACHE.set(body, byKey);
    }
    byKey.set(key, out);
    if (byKey.size > 8) byKey.delete(byKey.keys().next().value as string);
    return out;
}

/** Frame `b` of a fight motion on this body, from the character's own pose. */
export function fightPose(id: FightId, base: Pose, body: Body, b: Beat): Pose {
    const { frames, guard } = routine(body, id, b.seed ?? 1, b.seconds);
    if (!frames.length) return base;
    const t = clock(b);
    const f = Math.min(frames.length - 1, Math.round(t * MOVE_FPS));
    // on the balls of the feet in the guard: a light bounce, twice a second
    const d: Add = {};
    const bounce = 0.5 - 0.5 * Math.cos(Math.PI * 2 * 2.2 * t);
    kneeDip(d, bounce * guard[f], 5);
    const p = plus(frames[f], d);
    return blendPoses(base, p, swell(b, 0.35));
}
