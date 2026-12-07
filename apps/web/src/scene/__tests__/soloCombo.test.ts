// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { strikeAt } from '@/character/acting/fightMoves';
import { actPose, actTiming } from '@/character/acting/act';
import {
    SOLO_MOVES,
    SOLO_PRESETS,
    comboFits,
    comboSeconds,
    parseSoloCombo,
    type SoloCombo,
} from '@/character/acting/soloCombo';
import { DEFAULT_ACTING, parseActing, type Acting } from '@/character/acting/types';
import { defaultCharacter, parseCamera } from '@/character/schema/parse';
import { bakeClip } from '../clips/bake';
import { characterRecipe, readClipRecipe } from '../clips/recipe';

const me = defaultCharacter();
const combo = (moves: string[], o: Partial<SoloCombo> = {}): SoloCombo => ({
    moves,
    stance: 'orthodox',
    speed: 'normal',
    effects: true,
    ...o,
});
const acting = (c: SoloCombo): Acting => ({
    ...DEFAULT_ACTING,
    posture: 'combo',
    combo: c,
    seconds: comboSeconds(c),
});
const beats = (a: Acting) => {
    const { n } = actTiming(a.seconds);
    return Array.from({ length: n }, (_, i) => ({ i, n, seconds: a.seconds }));
};
const poses = (a: Acting) => beats(a).map((b) => actPose(me, a, b).pose.joints);

describe('solo combos', () => {
    it('offers every boxing, Muay Thai and MMA move, no hit reactions', () => {
        const count = (g: string) => SOLO_MOVES.filter((m) => m.group === g).length;
        expect([count('Boxing'), count('Muay Thai'), count('MMA')]).toEqual([19, 14, 14]);
        expect(SOLO_MOVES.some((m) => m.id === 'cs-knockdown')).toBe(false);
    });

    it('has presets that fit one clip', () => {
        for (const p of SOLO_PRESETS) {
            expect(comboFits(p), p.id).toBe(true);
            expect(parseSoloCombo(p)?.moves, p.id).toEqual(p.moves);
        }
    });

    it('cleans a saved combo: unknown moves go, the clip stays within its length', () => {
        expect(parseSoloCombo({ moves: ['nope'] })).toBeNull();
        const long = parseSoloCombo({ moves: Array(30).fill('cs-armbar-setup'), speed: 'slow' })!;
        expect(comboFits(long)).toBe(true);
        expect(long.moves.length).toBeGreaterThan(0);
    });

    it('takes the clip length from the moves', () => {
        const a = parseActing({ posture: 'combo', combo: combo(['cs-jab']), seconds: 8 })!;
        expect(a.seconds).toBe(comboSeconds(combo(['cs-jab'])));
        expect(a.seconds).toBeLessThan(8);
    });

    it('moves differently by order, stance and choice', () => {
        const base = poses(acting(combo(['cs-jab', 'cs-kick-body'])));
        expect(poses(acting(combo(['cs-kick-body', 'cs-jab'])))).not.toEqual(base);
        expect(
            poses(acting(combo(['cs-jab', 'cs-kick-body'], { stance: 'southpaw' }))),
        ).not.toEqual(base);
    });

    it('shows every strike at full stretch on some drawing, even in a long fast clip', () => {
        const a = acting(combo(Array(10).fill('cs-jab'), { speed: 'fast' }));
        const hit = beats(a)
            .map((b) => strikeAt(me.body, a.combo!, b))
            .filter((s) => s?.k === 0)
            .map((s) => s!.index);
        expect(new Set(hit).size).toBe(a.combo!.moves.length);
    });

    it('survives the save and draws motion lines only when they are on', () => {
        const draw = (effects: boolean) => {
            const r = characterRecipe(me, parseCamera({}), {
                ...acting(combo(['cs-cross'], { effects })),
            });
            const back = readClipRecipe(JSON.parse(JSON.stringify(r)));
            expect(back).toEqual(r);
            const clip = bakeClip(r)!;
            return Array.from({ length: clip.meta.count }, (_, i) => clip.frame(i).svg).join('');
        };
        expect(draw(true)).toContain('class="fx"');
        expect(draw(false)).not.toContain('class="fx"');
    });
});
