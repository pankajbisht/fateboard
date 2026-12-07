import { MOVE_FPS } from '@/character/combat/ease';
import { COMBAT_MOVES, moveById } from '@/character/combat/registry';
import type { CombatMove, Stance } from '@/character/combat/types';

/**
 * Solo combos (docs/COMBAT_PACK.md §10.2): the user's own sequence of boxing, Muay Thai and MMA moves for one
 * fighter with no opponent. Plain JSON: the moves, the stance, the speed and whether strikes show motion lines.
 * The routine's length comes from the moves alone, so it is the same for every body.
 */
export const SOLO_SPEEDS = [
    { id: 'slow', name: 'Slow', rate: 0.7 },
    { id: 'normal', name: 'Normal speed', rate: 1 },
    { id: 'fast', name: 'Fast', rate: 1.35 },
] as const;
export type SoloSpeed = (typeof SOLO_SPEEDS)[number]['id'];

export interface SoloCombo {
    moves: string[];
    stance: Stance;
    speed: SoloSpeed;
    /** motion lines and a smear on each strike */
    effects: boolean;
}
export interface SavedSoloCombo extends SoloCombo {
    id: string;
    name: string;
}

/** the most moves, and the longest clip they may make (seconds) */
export const SOLO_MAX_MOVES = 10;
export const SOLO_MAX_SECONDS = 10;

export const speedRate = (id: SoloSpeed) => SOLO_SPEEDS.find((s) => s.id === id)?.rate ?? 1;

const groupOf = (m: CombatMove) =>
    m.discipline === 'boxing' ? 'Boxing' : m.discipline === 'muay-thai' ? 'Muay Thai' : 'MMA';

/** Every move one fighter can do alone: all but the hit reactions, the pad holder and the bare stance. */
export const SOLO_MOVES = COMBAT_MOVES.filter(
    (m) => m.discipline !== 'any' && m.category !== 'stance',
).map((m) => ({ id: m.id, name: m.name, group: groupOf(m) }));

const IDS = new Set(SOLO_MOVES.map((m) => m.id));

/** frames (24 a second) in the guard before the first move and after the last */
export const SOLO_LEAD = 8;
export const SOLO_TAIL = 11;
/** a short freeze at full stretch, so a strike reads */
export const SOLO_HOLD = 2;

/** A move that goes to the floor takes longer to get into and out of than one thrown from the guard. */
const goesLow = (m: CombatMove) =>
    m.category === 'ground' ||
    m.category === 'takedown' ||
    m.id === 'cs-sprawl' ||
    !!m.keys.peak.contact ||
    m.keys.peak.spec.ground === 'floor';

export const holdOf = (m: CombatMove) => (m.strike ? SOLO_HOLD : 0);
/** frames to blend from the guard into this move, and from its end back into the guard */
export const blendOf = (m: CombatMove) =>
    goesLow(m) ? { into: 8, back: 8 } : { into: 3, back: 4 };

const framesOf = (id: string) => {
    const m = moveById(id);
    if (!m) return 0;
    const { into, back } = blendOf(m);
    const n = (f: number) => Math.max(1, Math.round(f));
    return into + 1 + n(m.keys.peak.frames) + holdOf(m) + n(m.keys.recover.frames) + back;
};

/** The length of the routine in 24-a-second frames. */
export const comboFrames = (moves: readonly string[]) =>
    moves.reduce((sum, id) => sum + framesOf(id), SOLO_LEAD + SOLO_TAIL);

const rawSeconds = (c: Pick<SoloCombo, 'moves' | 'speed'>) =>
    comboFrames(c.moves) / MOVE_FPS / speedRate(c.speed);

/** The clip length for this combo, whole seconds. */
export const comboSeconds = (c: Pick<SoloCombo, 'moves' | 'speed'>) =>
    Math.min(SOLO_MAX_SECONDS, Math.max(1, Math.ceil(rawSeconds(c))));

/** Whether the moves fit in one clip at this speed. */
export const comboFits = (c: Pick<SoloCombo, 'moves' | 'speed'>) =>
    c.moves.length <= SOLO_MAX_MOVES && rawSeconds(c) <= SOLO_MAX_SECONDS;

const preset = (
    id: string,
    name: string,
    moves: string[],
    speed: SoloSpeed = 'normal',
): SavedSoloCombo => ({ id, name, moves, stance: 'orthodox', speed, effects: true });

export const SOLO_PRESETS: readonly SavedSoloCombo[] = [
    preset('solo-boxing', 'Boxing: one-two and hooks', [
        'cs-jab',
        'cs-cross',
        'cs-lead-hook',
        'cs-slip-right',
        'cs-cross',
        'cs-rear-uppercut',
    ]),
    preset('solo-boxing-defence', 'Boxing: defence drill', [
        'cs-high-guard',
        'cs-parry',
        'cs-slip-left',
        'cs-slip-right',
        'cs-duck',
        'cs-roll',
    ]),
    preset('solo-muay-thai', 'Muay Thai: kicks, knee, elbow', [
        'cs-teep',
        'cs-jab',
        'cs-kick-leg',
        'cs-check',
        'cs-front-knee',
        'cs-elbow-horizontal',
    ]),
    preset('solo-mma', 'MMA: punches into a takedown', [
        'cs-jab',
        'cs-cross',
        'cs-level-change',
        'cs-double-leg',
        'cs-sprawl',
    ]),
    preset('solo-mma-ground', 'MMA: ground and pound', [
        'cs-double-leg',
        'cs-mount',
        'cs-ground-pound',
        'cs-ground-pound',
    ]),
];

/** A saved or typed combo, cleaned: unknown moves are dropped, extra ones cut. Null with no moves left. */
export function parseSoloCombo(raw: unknown): SoloCombo | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (!Array.isArray(r.moves)) return null;
    const speed = SOLO_SPEEDS.find((s) => s.id === r.speed)?.id ?? 'normal';
    const moves = r.moves
        .filter((x): x is string => typeof x === 'string' && IDS.has(x))
        .slice(0, SOLO_MAX_MOVES);
    while (moves.length && !comboFits({ moves, speed })) moves.pop();
    if (!moves.length) return null;
    return {
        moves,
        stance: r.stance === 'southpaw' ? 'southpaw' : 'orthodox',
        speed,
        effects: r.effects !== false,
    };
}

export function parseSavedSoloCombo(raw: unknown): SavedSoloCombo | null {
    const c = parseSoloCombo(raw);
    const r = raw as Partial<SavedSoloCombo> | null;
    if (!c || typeof r?.id !== 'string' || typeof r.name !== 'string') return null;
    return { ...c, id: r.id, name: r.name.slice(0, 60) };
}
