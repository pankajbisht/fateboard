/* ══════════════════════════════ Types ══════════════════════════════ */

export const NUM_PROPS = [
    'left',
    'top',
    'scaleX',
    'scaleY',
    'angle',
    'skewX',
    'skewY',
    'opacity',
    'reveal',
] as const;
export const COLOR_PROPS = ['fill', 'stroke'] as const;
export type NumProp = (typeof NUM_PROPS)[number];
export type ColorProp = (typeof COLOR_PROPS)[number];
export type AnimProp = NumProp | ColorProp;
export const ANIMATABLE_PROPS: readonly AnimProp[] = [...NUM_PROPS, ...COLOR_PROPS];

export const isColorProp = (p: AnimProp): p is ColorProp =>
    (COLOR_PROPS as readonly string[]).includes(p);

/** `reveal` (0..1) drives typewriter text; it only exists on text tracks. */
export type PropValues = Partial<Record<NumProp, number>> & Partial<Record<ColorProp, string>>;
export type FullProps = Record<Exclude<NumProp, 'reveal'>, number> &
    Partial<Record<ColorProp, string>>;

export type Bezier = [number, number, number, number];

/** Pose-to-pose roles: key poses (the story), breakdowns (how it gets there), in-betweens (filler). */
export const KEY_KINDS = ['key', 'breakdown', 'inbetween'] as const;
export type KeyKind = (typeof KEY_KINDS)[number];
/** A track's repeat after its last key: loop, back and forth, or loop carrying on from the end (walks). */
export const CYCLE_MODES = ['loop', 'pingpong', 'offset'] as const;
export type CycleMode = (typeof CYCLE_MODES)[number];

/** One prop's curve from a key to the next (the graph editor's per-channel curve). */
export interface CurveSpec {
    easing: EasingName;
    bezier?: Bezier;
}
export type Vec2 = [number, number];
/** Bezier handles of a curved motion path: `in` shapes the path arriving at the key, `out` the path leaving it. */
export interface PathHandles {
    in?: Vec2;
    out?: Vec2;
}

export type EasingName =
    | 'linear'
    | 'hold'
    | 'easeInQuad'
    | 'easeOutQuad'
    | 'easeInOutQuad'
    | 'easeInCubic'
    | 'easeOutCubic'
    | 'easeInOutCubic'
    | 'easeInExpo'
    | 'easeOutExpo'
    | 'easeInOutExpo'
    | 'easeOutBack'
    | 'easeInOutBack'
    | 'easeOutElastic'
    | 'easeOutBounce'
    | 'spring'
    | 'auto';

export interface Keyframe {
    id: string;
    /** ms from timeline start */
    time: number;
    props: PropValues;
    /** easing of the segment that STARTS at this keyframe */
    easing: EasingName;
    /** when set, overrides `easing` with a custom cubic-bezier curve */
    bezier?: Bezier;
    /** pose-to-pose role (missing = 'key'); only how it is drawn and picked, never how it plays */
    kind?: KeyKind;
    /** per-prop curve of the outgoing segment (graph editor); a prop without one uses `easing` / `bezier` */
    curves?: Partial<Record<NumProp, CurveSpec>>;
    /** spatial bezier handles of the position path at this key, scene px relative to the key's left / top */
    path?: PathHandles;
}

export interface Track {
    objectId: string;
    label: string;
    rest: FullProps;
    /** original text, captured for text objects (needed by the typewriter / reveal prop) */
    fullText?: string;
    muted?: boolean;
    /** after the last key, repeat first → last key (missing = hold the last key) */
    cycle?: CycleMode;
    /** turn the object along its motion path (added to its own rotation) */
    orient?: boolean;
    keyframes: Keyframe[]; // sorted by time
}

export type Tracks = Record<string, Track>;

export interface AnimationData {
    version: 2;
    duration: number;
    fps: number;
    workIn: number;
    workOut: number | null;
    tracks: Tracks;
}
