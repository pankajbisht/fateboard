// @vitest-environment node
/**
 * Baking clips into drawings off the page's thread (docs/COMBAT_PACK.md §10, 2026-12-04, owner: "my animation
 * hangs the screen … use the way other animation tools handle it"): one SVG per frame cropped to where the people
 * are, the place drawn once; a lone character (Character mode) in one fixed frame; screentone as real patterns.
 */
import { describe, expect, it } from 'vitest';
import type { Acting } from '@/character/acting/types';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import { PX_PER_CM } from '@/character/render/pageScale';
import { DEFAULT_CAMERA } from '@/character/schema/parse';
import { COMBO_PRESETS } from '../combat/choreo';
import { pathBounds } from '../clips/bounds';
import { bakeClip, bakeSceneRecipe } from '../clips/bake';
import { recipeKey, type ClipRecipe } from '../clips/recipe';
import { renderScene } from '../render/renderScene';
import { newScene } from '../schema/parse';
import type { Scene } from '../schema/types';

const actor = (id: string, r: number, x: number) => ({
    id,
    character: fromRecipe(RECIPES[r], id),
    x,
    z: 0,
    facing: 0,
    lookAt: null,
});
const acting: Acting = {
    posture: 'wave',
    eyes: 'blink',
    mouth: 'talk',
    hair: 'breeze',
    seconds: 2,
};
const solo = (): Scene => ({ ...newScene(), actors: [actor('a', 4, 0)] });
const viewBox = (svg: string) =>
    svg
        .match(/viewBox="([^"]+)"/)![1]
        .split(' ')
        .map(Number);

describe('baking clips', () => {
    it('a scene clip: the place once, each frame cropped to the people, nothing cut off', () => {
        const r: ClipRecipe = { kind: 'acting', scene: solo(), ids: ['a'], acting, options: {} };
        const baked = bakeClip(r)!;
        expect(baked.meta).toMatchObject({ width: 800, count: 24, fps: 12, hits: [] });
        expect(baked.base).toContain('<svg');
        const clip = bakeSceneRecipe(r)!;
        for (const i of [0, 6, 12, 23]) {
            const f = baked.frame(i);
            const [x, y, w, h] = viewBox(f.svg);
            // the crop is a small part of the frame for one person …
            expect(w * h).toBeLessThan(0.35 * 1000 * (baked.meta.height / 0.8));
            // … and holds every shape of that frame
            for (const d of renderScene(clip.frames[i].scene, 'actors').items) {
                const b = pathBounds(d.d);
                expect(b[0]).toBeGreaterThanOrEqual(x - 0.01);
                expect(b[1]).toBeGreaterThanOrEqual(y - 0.01);
                expect(b[2]).toBeLessThanOrEqual(x + w + 0.01);
                expect(b[3]).toBeLessThanOrEqual(y + h + 0.01);
            }
            // the box is the crop on the page (0.8 px per frame unit)
            expect(f.box.map((v) => Math.round(v))).toEqual(
                [x * 0.8, y * 0.8, w * 0.8, h * 0.8].map((v) => Math.round(v)),
            );
        }
        expect(baked.frame(0).svg).not.toBe(baked.frame(12).svg);
    });

    it('a lone character (Character mode): one fixed frame for every drawing, sized like a placed character', () => {
        const c = fromRecipe(RECIPES[4], 'solo');
        const baked = bakeClip({
            kind: 'character',
            character: c,
            camera: DEFAULT_CAMERA,
            acting,
        })!;
        expect(baked.base).toBeNull();
        expect(baked.over).toBeNull();
        const views = [0, 8, 16, 23].map((i) => viewBox(baked.frame(i).svg).join(' '));
        expect(new Set(views).size).toBe(1);
        const [, , w, h] = viewBox(baked.frame(0).svg);
        expect(baked.meta.width).toBeCloseTo(w * PX_PER_CM, 0);
        expect(baked.meta.height).toBeCloseTo(h * PX_PER_CM, 0);
        expect(baked.frame(5).box).toEqual([0, 0, baked.meta.width, baked.meta.height]);
    });

    it('manga screentone becomes real dot patterns (pixels cannot take the page tone)', () => {
        const c = { ...fromRecipe(RECIPES[4], 'm'), style: 'manga' as const };
        const svg = bakeClip({
            kind: 'character',
            character: c,
            camera: DEFAULT_CAMERA,
            acting,
        })!.frame(0).svg;
        expect(svg).toContain('<pattern id="tone-');
        expect(svg).toContain('url(#tone-');
        expect(svg).not.toContain('#c8c8c8');
    });

    it('fight combos bake the same way; knockout frames are drawn whole', () => {
        const scene: Scene = { ...newScene(), actors: [actor('a', 4, -80), actor('b', 8, 80)] };
        const r: ClipRecipe = {
            scene,
            a: 'a',
            b: 'b',
            combo: COMBO_PRESETS.get('ko-sequence'),
            options: { maxDrawings: 24 },
        };
        const baked = bakeClip(r)!;
        expect(baked.meta.hits.length).toBeGreaterThan(0);
        expect(baked.meta.fullFrom).toBeLessThan(baked.meta.count);
        const full = baked.frame(baked.meta.count - 1);
        expect(full.box.slice(2).map(Math.round)).toEqual([
            Math.round(baked.meta.width),
            Math.round(baked.meta.height),
        ]);
    });

    it('refuses a recipe that no longer fits its scene; keys follow the recipe', () => {
        const r: ClipRecipe = { kind: 'acting', scene: solo(), ids: ['gone'], acting, options: {} };
        expect(bakeClip(r)).toBeNull();
        const a: ClipRecipe = { kind: 'acting', scene: solo(), ids: ['a'], acting, options: {} };
        expect(recipeKey(a)).toBe(recipeKey(JSON.parse(JSON.stringify(a))));
        expect(recipeKey(a)).not.toBe(recipeKey({ ...a, acting: { ...acting, seconds: 3 } }));
    });
});
