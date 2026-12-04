/**
 * A clip on the page is one image painted from the frame cache (docs/COMBAT_PACK.md §10, 2026-12-04, owner: "my
 * animation hangs the screen"; it held a Fabric drawing per frame, 6k–49k objects built in one frozen task). It
 * saves as a poster plus its recipe; after a load (undo, redo, page switch, reload) it paints from the same cached
 * frames, and a clip saved before (a drawing per frame) becomes one image.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fabric from 'fabric';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import type { Acting } from '@/character/acting/types';
import { DEFAULT_CAMERA } from '@/character/schema/parse';
import { frameGroup } from '@/lib/canvas/frameGroup';
import { serializeCanvas } from '@/lib/serialization';
import { COMBO_PRESETS } from '../combat/choreo';
import { buildClipObject, restoreClip, type ClipRuntime, type FightClipData } from '../clips/board';
import {
    createFrameCache,
    type BakeMessage,
    type Bitmap,
    type StartBake,
} from '../clips/frameCache';
import {
    actingRecipe,
    characterRecipe,
    fightRecipe,
    readClipRecipe,
    recipeKey,
} from '../clips/recipe';
import { newScene } from '../schema/parse';
import type { Scene } from '../schema/types';

const scene = (): Scene => ({
    ...newScene(),
    actors: [
        { id: 'a', character: fromRecipe(RECIPES[4], 'a'), x: 0, z: 0, facing: 0, lookAt: null },
        { id: 'b', character: fromRecipe(RECIPES[8], 'b'), x: 90, z: 0, facing: 0, lookAt: null },
    ],
});
const acting: Acting = {
    posture: 'wave',
    eyes: 'blink',
    mouth: 'talk',
    hair: 'breeze',
    seconds: 1,
};
const COUNT = 6;

type Clip = fabric.Group & { fightClip: FightClipData } & ClipRuntime;

/** A cache whose worker and rasterizer are fakes: every recipe bakes six 20 × 30 frames at once. */
function fakeCache() {
    const bakes: string[] = [];
    let offs = 0;
    const bake: StartBake = (r, on) => {
        bakes.push(recipeKey(r));
        queueMicrotask(() => {
            const m: BakeMessage = {
                type: 'meta',
                meta: { width: 200, height: 100, count: COUNT, fps: 12, hits: [], fullFrom: COUNT },
                base: 'place',
                over: null,
            };
            on(m);
            for (let i = 0; i < COUNT; i++)
                on({ type: 'frame', i, svg: `f${i}`, box: [10 + i, 5, 20, 30] });
            on({ type: 'done' });
        });
        return { cancel() {} };
    };
    const cache = createFrameCache({
        bake,
        raster: async (_svg, w, h) => ({ width: Math.round(w), height: Math.round(h) }) as Bitmap,
        budget: 64 * 2 ** 20,
        maxScale: 1,
        yieldToMain: async () => {},
    });
    const subscribe: typeof cache.subscribe = (key, fn) => {
        const off = cache.subscribe(key, fn);
        return () => {
            offs++;
            off();
        };
    };
    return { cache: { ...cache, subscribe }, bakes, offs: () => offs };
}

/** jsdom never loads an image: the poster "loads" at once (loadFromJSON waits for it). */
function imagesLoad() {
    const proto = HTMLImageElement.prototype;
    const real = Object.getOwnPropertyDescriptor(proto, 'src')!;
    beforeAll(() => {
        Object.defineProperty(proto, 'src', {
            configurable: true,
            get: real.get,
            set(this: HTMLImageElement, v: string) {
                real.set!.call(this, v);
                queueMicrotask(() => this.onload?.(new Event('load')));
            },
        });
    });
    afterAll(() => Object.defineProperty(proto, 'src', real));
}

async function placed(t = fakeCache()) {
    const group = (await buildClipObject(
        actingRecipe(scene(), ['a'], acting),
        'Wave',
        0,
        t.cache,
    )) as Clip;
    const canvas = new fabric.StaticCanvas(undefined, { renderOnAddRemove: false });
    canvas.add(group);
    return { t, canvas, group };
}

describe('clip recipes', () => {
    it('read back from a save with the same key (the preview, the page and an undo share frames)', () => {
        const recipes = [
            actingRecipe(scene(), ['a', 'b'], acting),
            characterRecipe(scene().actors[0].character, DEFAULT_CAMERA, acting),
            fightRecipe(scene(), 'a', 'b', COMBO_PRESETS.get('sparring'), {}),
        ];
        for (const r of recipes) {
            const back = readClipRecipe(JSON.parse(JSON.stringify(r)));
            expect(back).toBeTruthy();
            expect(recipeKey(back!)).toBe(recipeKey(r));
        }
        expect(recipeKey(recipes[0])).not.toBe(recipeKey(actingRecipe(scene(), ['a'], acting)));
    });

    it('old fight recipes (no kind) still read; broken ones do not', () => {
        const old = readClipRecipe({
            scene: scene(),
            a: 'a',
            b: 'b',
            combo: COMBO_PRESETS.get('sparring'),
            options: {},
        });
        expect(old).toMatchObject({ a: 'a', b: 'b' });
        const r = actingRecipe(scene(), ['a'], acting);
        expect(readClipRecipe({ ...r, ids: 'a' })).toBeNull();
        expect(readClipRecipe({ ...r, acting: null })).toBeNull();
        expect(readClipRecipe({ kind: 'character', character: null, acting })).toBeNull();
    });
});

describe('clip on the page', () => {
    imagesLoad();

    it('is one image that shows the frame for the playhead', async () => {
        const { group, t } = await placed();
        const kids = group.getObjects();
        expect(kids).toHaveLength(1);
        expect(kids[0]).toBeInstanceOf(fabric.FabricImage);
        expect(group.fightClip).toMatchObject({ raster: true, count: COUNT, fps: 12, first: 0 });
        expect(group.width).toBe(200);
        expect(group.height).toBe(100);
        await t.cache.whenReady(group.fightClip.recipe!, 'all');
        expect(group.__clipShow!(3)).toBe(true);
        expect(group.__clipFrame).toBe(3);
        // the same frame again: nothing to paint, no render
        expect(group.__clipShow!(3)).toBe(false);
        expect(await group.__clipReady!()).toBe(true);
    });

    it('saves a poster and the recipe, never the frames', async () => {
        const { canvas } = await placed();
        const json = serializeCanvas(canvas as never) as { objects: Record<string, unknown>[] };
        const clip = json.objects[0] as {
            objects: { type: string; src: string }[];
            fightClip: object;
        };
        expect(clip.objects).toHaveLength(1);
        expect(clip.objects[0].src).toMatch(/^data:image\//);
        expect(clip.fightClip).toMatchObject({
            raster: true,
            recipe: { kind: 'acting', ids: ['a'] },
        });
        // a few kB, not a drawing per frame
        expect(JSON.stringify(json).length).toBeLessThan(60_000);
    });

    it('a loaded poster paints from the cached frames again, without baking again', async () => {
        const { canvas, group, t } = await placed();
        const json = serializeCanvas(canvas as never);
        canvas.remove(group);
        // off the page, the clip no longer holds its frames
        expect(t.offs()).toBe(1);
        const to = new fabric.StaticCanvas(undefined, { renderOnAddRemove: false });
        await to.loadFromJSON(json);
        const loaded = to.getObjects()[0] as Clip;
        expect(loaded.__clipShow).toBeUndefined();
        expect(await restoreClip(loaded, t.cache)).toBe(true);
        expect(t.bakes).toHaveLength(1);
        const img = loaded.getObjects()[0] as fabric.FabricImage;
        expect(img.getElement()).toBeInstanceOf(HTMLCanvasElement);
        // it still saves the poster
        expect(img.toObject().src).toMatch(/^data:image\//);
        await t.cache.whenReady(loaded.fightClip.recipe!, 'all');
        expect(loaded.__clipShow!(5)).toBe(true);
        // restored once
        expect(await restoreClip(loaded, t.cache)).toBe(false);
    });

    it('a clip saved before (a drawing per frame) becomes one image', async () => {
        const t = fakeCache();
        const frames = [0, 1, 2].map((i) =>
            frameGroup(
                [
                    new fabric.Rect({
                        originX: 'left',
                        originY: 'top',
                        left: i,
                        width: 5,
                        height: 5,
                    }),
                ],
                200,
                100,
            ),
        );
        const old = frameGroup(frames, 200, 100) as Clip;
        old.set({ left: 300, top: 40 });
        old.fightClip = {
            name: 'Old wave',
            start: 250,
            fps: 24,
            count: 3,
            hits: [],
            first: 0,
            over: -1,
            fullFrom: 3,
            recipe: JSON.parse(JSON.stringify(actingRecipe(scene(), ['a'], acting))),
        };
        expect(await restoreClip(old, t.cache)).toBe(true);
        const kids = old.getObjects();
        expect(kids).toHaveLength(1);
        expect(kids[0]).toBeInstanceOf(fabric.FabricImage);
        // the same object (its id, animation and notes stay), in the same place, timed from the recipe
        expect(old.fightClip).toMatchObject({
            name: 'Old wave',
            start: 250,
            raster: true,
            count: COUNT,
            fps: 12,
            fullFrom: COUNT,
        });
        expect([old.left, old.top]).toEqual([300, 40]);
        expect(old.__clipShow).toBeTypeOf('function');
    });

    it('a clip without a valid recipe stays as it is', async () => {
        const t = fakeCache();
        const old = frameGroup([], 10, 10) as Clip;
        old.fightClip = {
            name: 'x',
            start: 0,
            fps: 12,
            count: 0,
            hits: [],
            first: 0,
            over: -1,
            fullFrom: 0,
        };
        expect(await restoreClip(old, t.cache)).toBe(false);
        expect(t.bakes).toHaveLength(0);
    });
});
