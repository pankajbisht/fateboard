import { EASES, ease } from '@/character/combat/ease';
import type { Emotion, Face } from '@/character/schema/types';
import type { Rand } from '@fateboard/core/random';
import { postureDef, type Acting } from './types';

/**
 * The eyes, mouth and hair channels of an acting clip (docs/COMBAT_PACK.md "Acting clips"): one value per drawn
 * frame, from a random source seeded per character, so two people never blink or talk in step and the same recipe
 * always draws the same clip. They drive what the face and hair already have: `face.blink`, `face.gaze`,
 * `face.viseme` (lip-sync shapes), the emotion, and the wind strength on the hair and hanging cloth. A null keeps
 * the character's own value.
 */
export interface FaceFrame {
    blink: number | null;
    gaze: Face['gaze'] | null;
    viseme: string | null;
    emotion: Emotion | null;
    /** 0..1 wind on hair and cloth; null = the character's own */
    wind: number | null;
}

/** this character's turn when everyone takes turns talking (k of `of`), else null */
export interface Turn {
    k: number;
    of: number;
}

/** the lip-sync shapes of speech (no `rest`), roughly as often as they come in talk */
const SPEECH = ['aa', 'ee', 'ih', 'oh', 'aa', 'ih', 'mbp', 'ff', 'th', 'uu', 'ee'] as const;

/** blink frames: fast shut, held one frame, slower open (fewer frames at a low drawing rate) */
function blinks(n: number, fps: number, r: Rand): number[] {
    const out = new Array<number>(n).fill(0);
    const shape = fps >= 10 ? [0.55, 1, 0.3] : [1, 0.35];
    for (let t = r.range(0.2, 1.4); t < n / fps; t += r.range(1.8, 4)) {
        const f = Math.round(t * fps);
        shape.forEach((v, k) => {
            if (f + k < n) out[f + k] = v;
        });
    }
    return out;
}

/** the eyes dart to a new spot every second or two, starting from where they look */
function glances(n: number, fps: number, r: Rand, own: Face['gaze']): Face['gaze'][] {
    const out: Face['gaze'][] = [];
    let at = own;
    let next = Math.round(r.range(0.5, 1.2) * fps);
    for (let i = 0; i < n; i++) {
        if (i === next) {
            at = { x: +r.range(-0.7, 0.7).toFixed(2), y: +r.range(-0.25, 0.3).toFixed(2) };
            next = i + Math.max(2, Math.round(r.range(0.8, 2) * fps));
        }
        out.push(at);
    }
    return out;
}

/** phrases of syllables (about six a second) with short pauses; `rest` outside [from, to) */
function speech(n: number, fps: number, r: Rand, from = 0, to = n): string[] {
    const out = new Array<string>(n).fill('rest');
    const syl = Math.max(1, Math.round(fps / 6));
    let i = from + Math.round(r.range(0, 0.3) * fps);
    let last = '';
    while (i < to) {
        const end = Math.min(to, i + Math.round(r.range(1.2, 2.6) * fps));
        for (; i < end; i += syl) {
            let v: string = r.pick(SPEECH);
            if (v === last) v = r.pick(SPEECH);
            last = v;
            for (let k = 0; k < syl && i + k < end; k++) out[i + k] = v;
        }
        i += Math.round(r.range(0.3, 0.8) * fps);
    }
    return out;
}

/** "ha ha ha": the mouth opens and half shuts on each beat, in bursts */
function laughter(n: number, fps: number): string[] {
    const beat = Math.max(1, Math.round(fps / 8));
    const burst = Math.round(1.2 * fps);
    const gap = Math.round(0.4 * fps);
    return Array.from({ length: n }, (_, i) => {
        const at = i % (burst + gap);
        return at >= burst ? 'rest' : Math.floor(at / beat) % 2 ? 'ih' : 'aa';
    });
}

/** wind strength per frame: a steady breeze that rises and falls, or calm broken by gusts */
function winds(kind: Acting['hair'], n: number, fps: number, r: Rand): (number | null)[] {
    if (kind === 'still') return new Array<number | null>(n).fill(null);
    const seconds = n / fps;
    const c = Math.max(1, Math.round(seconds * 0.35));
    const shift = r.range(0, Math.PI * 2);
    if (kind === 'breeze')
        return Array.from({ length: n }, (_, i) => {
            const u = (Math.PI * 2 * i) / n;
            return 0.3 + 0.12 * Math.sin(c * u) + 0.05 * Math.sin(3 * c * u + shift);
        });
    const out = new Array<number>(n).fill(0.12);
    for (let t = r.range(0.2, 0.9); t < seconds; t += r.range(1, 2.2)) {
        const peak = r.range(0.5, 0.9);
        for (let i = 0; i < n; i++) {
            const dt = i / fps - t;
            // up in a quarter second, dying away over the next 0.6 s
            const g =
                dt < -0.25 || dt > 0.6
                    ? 0
                    : dt < 0
                      ? EASES.settle(1 + dt / 0.25)
                      : 1 - EASES.settle(dt / 0.6);
            out[i] = Math.max(out[i], 0.12 + (peak - 0.12) * g);
        }
    }
    return out;
}

/** Every frame's face and hair values for one character. */
export function faceTracks(
    acting: Acting,
    n: number,
    fps: number,
    r: Rand,
    own: Face,
    turn: Turn | null,
): FaceFrame[] {
    const blink = acting.eyes === 'still' ? null : blinks(n, fps, r);
    const gaze = acting.eyes === 'glance' ? glances(n, fps, r, own.gaze) : null;
    let mouth: string[] | null = null;
    if (acting.mouth === 'talk' || (acting.mouth === 'turns' && !turn)) mouth = speech(n, fps, r);
    else if (acting.mouth === 'turns' && turn) {
        // an equal share each, in turn, with a beat of quiet at every hand-over
        const from = Math.round((turn.k * n) / turn.of);
        const to = Math.round(((turn.k + 1) * n) / turn.of);
        const pad = Math.min(2, Math.floor((to - from) / 4));
        mouth = speech(n, fps, r, from + pad, to - pad);
    } else if (acting.mouth === 'laugh') mouth = laughter(n, fps);
    const wind = winds(acting.hair, n, fps, r);
    // a body motion with a feeling (crying, cheering, fighting) shows it when the mouth brings none
    const felt = postureDef(acting.posture).emotion;
    return Array.from({ length: n }, (_, i) => {
        const u = n > 1 ? i / (n - 1) : 1;
        const emotion: Emotion | null =
            acting.mouth === 'smile'
                ? { id: 'happy', intensity: +(0.9 * ease('settle', u / 0.4)).toFixed(3) }
                : acting.mouth === 'laugh'
                  ? { id: 'laughing', intensity: 0.9 }
                  : felt
                    ? { id: felt, intensity: +(0.85 * ease('settle', u / 0.15)).toFixed(3) }
                    : null;
        return {
            blink: blink ? blink[i] : null,
            gaze: gaze ? gaze[i] : null,
            viseme: mouth ? mouth[i] : null,
            emotion,
            wind: wind[i],
        };
    });
}
