import { SOLO_PRESETS, comboSeconds, parseSoloCombo, type SoloCombo } from './soloCombo';

/**
 * Acting clips (docs/COMBAT_PACK.md "Acting clips", 2026-12-04, owner: "animation on a single character … posture,
 * eye, hair, mouth … on single, double and more characters"): what the chosen characters do, as four channels that
 * mix freely. Pure data; `clip.ts` bakes it into drawings for the timeline like a fight clip. Second pass (owner,
 * 2026-12-04: "walking, running, speaking … fighting … general action of humans"): moving (walk, run, sneak, march,
 * jump, dance), talking with the hands, everyday gestures and feelings, and fighting on one's own.
 */

/** what a body motion is listed under, in this order */
export const POSTURE_GROUPS = ['Idle', 'Move', 'Talk', 'Gesture', 'Feeling', 'Fight'] as const;

export const POSTURES = [
    { id: 'still', name: 'Body still', group: 'Idle' },
    { id: 'breathe', name: 'Breathe', group: 'Idle' },
    { id: 'sway', name: 'Shift weight', group: 'Idle' },
    { id: 'look-around', name: 'Look around', group: 'Idle' },
    { id: 'bounce', name: 'Bounce (excited)', group: 'Idle' },
    { id: 'walk', name: 'Walk', group: 'Move' },
    { id: 'run', name: 'Run', group: 'Move' },
    { id: 'sneak', name: 'Sneak (tiptoe)', group: 'Move' },
    { id: 'march', name: 'March', group: 'Move' },
    { id: 'jump', name: 'Jump', group: 'Move' },
    { id: 'dance', name: 'Dance', group: 'Move' },
    { id: 'talk-hands', name: 'Talk with hands', group: 'Talk', mouth: 'talk' },
    { id: 'nod', name: 'Nod (yes)', group: 'Talk' },
    { id: 'shake', name: 'Shake head (no)', group: 'Talk' },
    { id: 'shrug', name: 'Shrug', group: 'Talk' },
    { id: 'think', name: 'Think (hand on chin)', group: 'Talk', mouth: 'still' },
    { id: 'wave', name: 'Wave', group: 'Gesture' },
    { id: 'point', name: 'Point', group: 'Gesture' },
    { id: 'come-here', name: 'Come here (beckon)', group: 'Gesture' },
    { id: 'clap', name: 'Clap', group: 'Gesture' },
    { id: 'cheer', name: 'Cheer', group: 'Gesture', emotion: 'excited' },
    { id: 'thumbs-up', name: 'Thumbs up', group: 'Gesture' },
    { id: 'salute', name: 'Salute', group: 'Gesture' },
    { id: 'bow', name: 'Bow', group: 'Gesture' },
    { id: 'cross-arms', name: 'Cross arms', group: 'Gesture' },
    { id: 'stretch', name: 'Stretch', group: 'Gesture' },
    { id: 'laugh', name: 'Laugh (shoulders shake)', group: 'Feeling', mouth: 'laugh' },
    { id: 'cry', name: 'Cry (sob)', group: 'Feeling', mouth: 'still', emotion: 'crying' },
    { id: 'facepalm', name: 'Facepalm', group: 'Feeling', mouth: 'still', emotion: 'embarrassed' },
    { id: 'fight-stance', name: 'Fighting stance', group: 'Fight', emotion: 'determined' },
    { id: 'shadow-box', name: 'Punches (shadow boxing)', group: 'Fight', emotion: 'determined' },
    { id: 'kicks', name: 'Kicks and knees', group: 'Fight', emotion: 'determined' },
    { id: 'dodge', name: 'Dodge and weave', group: 'Fight', emotion: 'determined' },
    {
        id: 'combo',
        name: 'Your combo (pick the moves)',
        mouth: 'still',
        group: 'Fight',
        emotion: 'determined',
    },
] as const;
export const EYES = [
    { id: 'still', name: 'Eyes open' },
    { id: 'blink', name: 'Blink' },
    { id: 'glance', name: 'Glance around' },
] as const;
export const MOUTHS = [
    { id: 'still', name: 'Mouth still' },
    { id: 'talk', name: 'Talk' },
    /** with two or more chosen: one talks at a time, in the order they stand in the scene */
    { id: 'turns', name: 'Take turns talking' },
    { id: 'smile', name: 'Break into a smile' },
    { id: 'laugh', name: 'Laugh' },
] as const;
export const HAIRS = [
    { id: 'still', name: 'Hair still' },
    { id: 'breeze', name: 'Breeze' },
    { id: 'gusts', name: 'Gusts of wind' },
] as const;

export type PostureId = (typeof POSTURES)[number]['id'];

/** One body motion: its list group, the mouth it suggests, the face it brings when the mouth sets none. */
export interface PostureDef {
    id: PostureId;
    name: string;
    group: (typeof POSTURE_GROUPS)[number];
    mouth?: MouthId;
    emotion?: string;
}
const DEFS = new Map<string, PostureDef>((POSTURES as readonly PostureDef[]).map((p) => [p.id, p]));
export const postureDef = (id: PostureId): PostureDef =>
    DEFS.get(id) ?? (POSTURES[0] as PostureDef);

/** motions that go somewhere: across a scene the body moves over the floor (else on the spot) */
export const TRAVELS: ReadonlySet<PostureId> = new Set<PostureId>([
    'walk',
    'run',
    'sneak',
    'march',
]);
/** motions that reach far from the pose (steps, jumps, kicks): framed from every drawing, not a sample */
export const reachesFar = (id: PostureId) => ['Move', 'Fight'].includes(postureDef(id).group);
export type EyesId = (typeof EYES)[number]['id'];
export type MouthId = (typeof MOUTHS)[number]['id'];
export type HairId = (typeof HAIRS)[number]['id'];

export interface Acting {
    posture: PostureId;
    eyes: EyesId;
    mouth: MouthId;
    hair: HairId;
    /** clip length in seconds */
    seconds: number;
    /**
     * walking, running … in a scene: false = on the spot; missing = across the scene, the way the body faces. A lone
     * character (Character mode) always moves on the spot.
     */
    across?: boolean;
    /** the moves of the `combo` motion; its length sets `seconds` */
    combo?: SoloCombo;
}

export const ACTING_SECONDS = { min: 1, max: 10 } as const;
/** the longest clip a combo or a sequence of actions may make */
export const LONG_SECONDS = 20;

export const DEFAULT_ACTING: Acting = {
    posture: 'breathe',
    eyes: 'blink',
    mouth: 'talk',
    hair: 'still',
    seconds: 4,
};

const pick = <T extends string>(v: unknown, list: readonly { id: T }[], fallback: T): T =>
    list.some((x) => x.id === v) ? (v as T) : fallback;

/** A saved or typed choice, cleaned: unknown motions fall back on the defaults, the length is clamped. */
export function parseActing(raw: unknown): Acting | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const s = typeof r.seconds === 'number' && Number.isFinite(r.seconds) ? r.seconds : 4;
    const posture = pick(r.posture, POSTURES, DEFAULT_ACTING.posture);
    const combo = posture === 'combo' ? (parseSoloCombo(r.combo) ?? SOLO_PRESETS[0]) : null;
    return {
        posture,
        eyes: pick(r.eyes, EYES, DEFAULT_ACTING.eyes),
        mouth: pick(r.mouth, MOUTHS, DEFAULT_ACTING.mouth),
        hair: pick(r.hair, HAIRS, DEFAULT_ACTING.hair),
        seconds: combo
            ? comboSeconds(combo)
            : Math.min(ACTING_SECONDS.max, Math.max(ACTING_SECONDS.min, Math.round(s))),
        ...(combo ? { combo: parseSoloCombo(combo)! } : {}),
        ...(r.across === false ? { across: false } : {}),
    };
}
