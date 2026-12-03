import type { Body } from '../schema/types';
import { VARIANTS } from './proportions';

/**
 * The manga anatomy table (docs/CHARACTER_STUDIO.md, manga body). Measured from a reference figure drawing of a man
 * and a woman standing, as a fraction of the standing height H and in head units (hu = H / heads): where the arms
 * end (the fingertips at crotch height, so the arm from shoulder joint to fingertip is about 0.36 H), how thick each
 * limb is (a radius, as a share of H), how wide the shoulders, waist and hips are. Male and female columns blend with
 * the gender slider; muscle and fat then thicken what they thicken. The classic body never reads this table.
 */
type Pair = readonly [male: number, female: number];
const mix = (p: Pair, gender: number) => p[0] + (p[1] - p[0]) * gender;

/** Lengths along the bone, as a share of H. */
const LEN = {
    upperArm: [0.152, 0.143] as Pair,
    foreArm: [0.122, 0.114] as Pair,
    hand: [0.08, 0.072] as Pair,
};
/**
 * Foot length in head units. Not measured from the reference (its feet are foreshortened): the figure-drawing
 * convention of about one head for a man, a little less for a woman (manga feet are small).
 */
const FOOT_HU: Pair = [1, 0.88];
/**
 * Radii (half the width), as a share of H. Measured from the owner's reference sheet (2026-11-24: a teen boy drawn in
 * clean line art, 7.6 heads; widths read off its outline, row by row): the limbs are slim (upper arm 0.27 head wide,
 * forearm 0.24, wrist 0.15, neck 0.41, thigh 0.5 bare). The female column keeps the same ratios to the male one as the
 * first reference did, with a fuller thigh against her frame (an hourglass).
 */
const RADIUS = {
    upperArm: [0.0178, 0.0152] as Pair,
    foreArm: [0.0158, 0.0134] as Pair,
    wrist: [0.0102, 0.0088] as Pair,
    thigh: [0.0335, 0.0335] as Pair,
    knee: [0.026, 0.022] as Pair,
    ankle: [0.0158, 0.0125] as Pair,
    neck: [0.027, 0.0235] as Pair,
};
/**
 * Widths in head units (hu): shoulder joints apart, waist, hips (full widths of the body, arms excluded). From the
 * reference sheet: the outer shoulders 1.67 hu (joints 1.36 plus the arms' deltoids), the waist 1.05, the hips 1.25
 * (bare; 1.33 in jeans), so a man is a V. A woman keeps the hourglass (DECISIONS 2026-11-24): narrower shoulders,
 * hips about as wide as them, a waist under 0.65 of the hips.
 */
const WIDTH_HU = {
    shoulder: [1.36, 1.17] as Pair,
    waist: [1.05, 0.8] as Pair,
    hip: [1.25, 1.4] as Pair,
    chest: [1.2, 0.95] as Pair,
};

/**
 * Strong builds (BUG-299). The table is a slim reference and fat / muscle thicken it in a straight line, so `heavy` and
 * `muscular` were drawn almost as slim as `slim`. From here on they grow faster; below it nothing changes, so the
 * measured bodies (and the average one) stay as they are. 1 = the presets (fat 0.85, muscle 0.95).
 */
const heavyOf = (b: Body) => Math.max(0, b.fat - 0.35) / 0.5;
const strongOf = (b: Body) => (Math.max(0, b.muscle - 0.55) / 0.4) * (1 - 0.35 * b.gender);

export interface MangaAnatomy {
    upperArm: number;
    foreArm: number;
    hand: number;
    foot: number;
    r: {
        upperArm: number;
        foreArm: number;
        wrist: number;
        thigh: number;
        knee: number;
        ankle: number;
        neck: number;
    };
    /** distance between the shoulder joints as the skeleton wants it (it puts them at 0.46 of it from the centre) */
    shoulderW: number;
    waistW: number;
    hipW: number;
    /** the body (arms excluded) at the chest, full width */
    chestW: number;
    /** how much deeper (front to back) a strong build's chest is: added to its depth factor */
    chestDeeper: number;
    /** × the waist's depth; a heavy belly is round in profile, not a flat waist pushed forward */
    waistDeep: number;
    /** × the belly's reach forward (the deeper waist already carries a part of it) */
    bellyK: number;
    /** 0..1: the arm is big enough that the shoulder line must run on into the deltoid (mangaShoulder.ts) */
    deltoid: number;
}

export function mangaAnatomy(b: Body, H: number, headH: number, grown: number): MangaAnatomy {
    const g = b.gender;
    const m = b.muscle;
    const f = b.fat;
    const heavy = heavyOf(b);
    const strong = strongOf(b);
    // a child is not a small adult: the limbs are a little thicker against the height
    const child = 1 + (1 - grown) * 0.18;
    const k = (v: number) => v * H * child;
    // the variant's build (seinen broader); 1 for the measured variants
    const breadth = VARIANTS[b.mangaVariant].breadth;
    return {
        upperArm: mix(LEN.upperArm, g) * H * (1 + (b.armLength - 0.5) * 0.14),
        foreArm: mix(LEN.foreArm, g) * H * (1 + (b.armLength - 0.5) * 0.14),
        hand: mix(LEN.hand, g) * H,
        foot: mix(FOOT_HU, g) * headH,
        r: {
            upperArm:
                k(mix(RADIUS.upperArm, g)) *
                (0.92 + 0.3 * m + 0.25 * f + 0.32 * heavy + 0.38 * strong),
            foreArm:
                k(mix(RADIUS.foreArm, g)) *
                (0.94 + 0.22 * m + 0.18 * f + 0.25 * heavy + 0.22 * strong),
            wrist:
                k(mix(RADIUS.wrist, g)) *
                (0.96 + 0.1 * m + 0.08 * f + 0.14 * heavy + 0.08 * strong),
            thigh:
                k(mix(RADIUS.thigh, g)) * (0.9 + 0.16 * m + 0.4 * f + 0.32 * heavy + 0.22 * strong),
            knee: k(mix(RADIUS.knee, g)) * (0.95 + 0.1 * m + 0.2 * f + 0.22 * heavy + 0.1 * strong),
            ankle:
                k(mix(RADIUS.ankle, g)) *
                (0.97 + 0.06 * m + 0.1 * f + 0.16 * heavy + 0.06 * strong),
            neck: k(mix(RADIUS.neck, g)) * (0.92 + 0.3 * m + 0.35 * heavy + 0.28 * strong),
        },
        // shoulder joints sit at 0.46 of the shoulderW parameter from the middle
        shoulderW:
            ((mix(WIDTH_HU.shoulder, g) * headH) / 0.46 / 2) *
                (0.9 + 0.2 * b.shoulderWidth) *
                breadth +
            H * 0.012 * m +
            headH * (0.3 * strong + 0.16 * heavy),
        waistW:
            ((mix(WIDTH_HU.waist, g) * headH) / 0.8) * (1 + 0.55 * f + mix([0.36, 0.5], g) * heavy),
        chestW:
            mix(WIDTH_HU.chest, g) *
            headH *
            (0.92 + 0.14 * m + 0.1 * f + 0.34 * heavy + 0.24 * strong) *
            breadth,
        hipW: mix(WIDTH_HU.hip, g) * headH * (0.9 + 0.2 * b.hipWidth) + H * 0.03 * (f + heavy),
        chestDeeper: 0.4 * heavy + 0.28 * strong,
        waistDeep: 1 + 0.3 * heavy,
        bellyK: 1 / (1 + 0.12 * heavy),
        deltoid: Math.min(1, 2.5 * Math.max(heavy, strong)),
    };
}
