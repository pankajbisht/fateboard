// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parsePlans, type ActingStep } from '@/character/acting/sequence';
import { DEFAULT_ACTING, type Acting } from '@/character/acting/types';
import { defaultCharacter, parseCamera } from '@/character/schema/parse';
import { buildActingClip } from '../acting/clip';
import { actingRecipe, characterRecipe, comboRecipe, readClipRecipe } from '../clips/recipe';
import { bakeClip, bakeSceneRecipe } from '../clips/bake';
import { COMBO_PRESETS } from '../combat/choreo';
import { newScene } from '../schema/parse';
import type { Scene } from '../schema/types';

const scene = (count: number): Scene => {
    const actors = Array.from({ length: count }, (_, i) => ({
        id: `a${i + 1}`,
        x: i * 90 - 90,
        z: 0,
        facing: 90,
        lookAt: null,
        character: defaultCharacter(`P${i + 1}`),
    }));
    return { ...newScene(), actors };
};
const still: Acting = { ...DEFAULT_ACTING, posture: 'still', mouth: 'still', eyes: 'still' };
const plan: ActingStep[] = [
    { posture: 'walk', seconds: 3 },
    { posture: 'bow', seconds: 2 },
];

describe('sequences', () => {
    it('drops steps past the clip length', () => {
        const long = Array(8).fill({ posture: 'walk', seconds: 4 });
        expect(parsePlans({ a1: long }).a1).toHaveLength(5);
        expect(parsePlans({ a1: 'x' })).toEqual({});
    });

    it('plays one action after another, only for whoever has a list', () => {
        const clip = buildActingClip(scene(2), ['a1', 'a2'], still, { plans: { a1: plan } })!;
        expect(clip.frames.length / clip.fps).toBeCloseTo(5);
        const x = (i: number, who: number) => clip.frames[i].scene.actors[who].x;
        const last = clip.frames.length - 1;
        const walkEnd = Math.round((3 / 5) * clip.frames.length) - 1;
        // walks across, then stays where it arrived and bows
        expect(x(walkEnd, 0) - x(0, 0)).toBeGreaterThan(50);
        expect(x(last, 0)).toBeCloseTo(x(walkEnd, 0), 0);
        expect(x(last, 1)).toBe(x(0, 1));
        const spine = (i: number) => clip.frames[i].scene.actors[0].character.rig.pose.joints;
        expect(spine(walkEnd + 12)).not.toEqual(spine(walkEnd));
    });

    it('survives the save', () => {
        const r = actingRecipe(scene(1), ['a1'], still, { a1: plan });
        expect(readClipRecipe(JSON.parse(JSON.stringify(r)))).toEqual(r);
        expect(r.options.plans?.a1).toHaveLength(2);
    });

    it('lets the others cheer while two fight', () => {
        const s = scene(3);
        const combo = COMBO_PRESETS.all[0];
        const quiet = bakeSceneRecipe(comboRecipe(s, combo, ['a1', 'a2'])!)!;
        const loud = bakeSceneRecipe(comboRecipe(s, combo, ['a1', 'a2'], { others: 'cheer' })!)!;
        // the set layer draws no actors: the one watching is in every frame (BUG-302)
        expect(quiet.base.actors).toEqual([]);
        expect(loud.base.actors).toEqual([]);
        for (const f of quiet.frames) expect(f.scene.actors.map((a) => a.id)).toContain('a3');
        const third = (i: number) => loud.frames[i].scene.actors.find((a) => a.id === 'a3')!;
        const mid = Math.floor(loud.frames.length / 2);
        expect(third(mid).character.rig.pose).not.toEqual(third(0).character.rig.pose);
    });

    it('walks the fighters in and bows before the first exchange', () => {
        const s = scene(2);
        const combo = COMBO_PRESETS.all[0];
        const plain = bakeSceneRecipe(comboRecipe(s, combo, ['a1', 'a2'])!)!;
        const led = bakeSceneRecipe(comboRecipe(s, combo, ['a1', 'a2'], { intro: 'walk-bow' })!)!;
        const added = led.frames.length / led.fps - plain.frames.length / plain.fps;
        expect(added).toBeGreaterThan(3.5);
        const gap = (i: number) => {
            const [a, b] = led.frames[i].scene.actors;
            return Math.abs(b.x - a.x);
        };
        const start = Math.round(4 * led.fps);
        // they start further apart and arrive where the fight begins
        expect(gap(0)).toBeGreaterThan(gap(start) + 60);
        expect(gap(start - 1)).toBeCloseTo(gap(start), 0);
        expect(led.hits[0]).toBeGreaterThan(start);
        expect(led.frames.length).toBeLessThanOrEqual(160);
    });

    it('allows a character on its own a sequence', () => {
        const r = characterRecipe(defaultCharacter(), parseCamera({}), still, plan);
        expect(readClipRecipe(JSON.parse(JSON.stringify(r)))).toEqual(r);
        expect(bakeClip(r)!.meta.count).toBe(60);
    });
});
