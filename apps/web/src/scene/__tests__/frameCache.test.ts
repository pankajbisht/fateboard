// @vitest-environment node
/**
 * The cache of drawn clip frames (docs/COMBAT_PACK.md §10, 2026-12-04, owner: "my animation hangs the screen"):
 * frames become pixels one per turn (the page never freezes), the poster first, shared between the preview and the
 * page, under a memory budget.
 */
import { describe, expect, it } from 'vitest';
import type { ClipMeta } from '../clips/bake';
import {
    createFrameCache,
    nearestFrame,
    paintFrame,
    type BakeMessage,
    type Bitmap,
    type StartBake,
} from '../clips/frameCache';
import type { ClipRecipe } from '../clips/recipe';

const recipe = (n: string) => ({ kind: 'character', id: n }) as unknown as ClipRecipe;
const meta = (count: number, o: Partial<ClipMeta> = {}): ClipMeta => ({
    width: 100,
    height: 50,
    count,
    fps: 12,
    hits: [],
    fullFrom: count,
    ...o,
});

function setup(o: { budget?: number; maxScale?: number } = {}) {
    const bakes: { on: (m: BakeMessage) => void; cancelled: boolean }[] = [];
    const drawn: string[] = [];
    let yields = 0;
    const bake: StartBake = (_r, on) => {
        const b = { on, cancelled: false };
        bakes.push(b);
        return {
            cancel() {
                b.cancelled = true;
            },
        };
    };
    const cache = createFrameCache({
        bake,
        raster: async (svg, w, h) => {
            drawn.push(svg);
            return { width: Math.round(w), height: Math.round(h) } as Bitmap;
        },
        budget: o.budget ?? 64 * 2 ** 20,
        maxScale: o.maxScale ?? 1.5,
        yieldToMain: async () => {
            yields++;
        },
    });
    const feed = (k: number, count: number, m: Partial<ClipMeta> = {}, base = true) => {
        const b = bakes[k];
        b.on({
            type: 'meta',
            meta: meta(count, m),
            base: base ? 'base' : null,
            over: base ? 'over' : null,
        });
        for (let i = 0; i < count; i++)
            b.on({ type: 'frame', i, svg: `f${i}`, box: [10, 5, 20, 30] });
        b.on({ type: 'done' });
    };
    return { cache, bakes, drawn, feed, yields: () => yields };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('clip frame cache', () => {
    it('draws one frame per turn, the poster (place, frame 0, front) first', async () => {
        const t = setup();
        const r = recipe('a');
        const first = t.cache.whenReady(r, 'first');
        const all = t.cache.whenReady(r, 'all');
        t.feed(0, 4);
        const e = (await first)!;
        expect(t.drawn.slice(0, 3)).toEqual(['base', 'f0', 'over']);
        expect(e.frames[0]).toBeTruthy();
        expect((await all)!.status).toBe('ready');
        expect(t.drawn).toEqual(['base', 'f0', 'over', 'f1', 'f2', 'f3']);
        // the page got a turn after every drawing
        expect(t.yields()).toBeGreaterThanOrEqual(t.drawn.length);
        expect(e.ready).toBe(4);
        expect(e.bytes).toBeGreaterThan(0);
    });

    it('the preview and the page share the frames: a recipe is baked once', async () => {
        const t = setup();
        const a = t.cache.get(recipe('a'));
        const b = t.cache.get(JSON.parse(JSON.stringify(recipe('a'))));
        expect(a).toBe(b);
        expect(t.bakes).toHaveLength(1);
    });

    it('a big clip is drawn at a smaller scale so it fits its share of the budget', async () => {
        const t = setup({ budget: 32 * 2 ** 20, maxScale: 2 });
        const big = t.cache.get(recipe('big'));
        t.bakes[0].on({
            type: 'meta',
            meta: meta(72, { width: 800, height: 450 }),
            base: null,
            over: null,
        });
        t.bakes[0].on({ type: 'frame', i: 0, svg: 'f0', box: [0, 0, 700, 400] });
        expect(big.scale).toBeLessThan(1);
        expect(big.scale).toBeGreaterThanOrEqual(0.5);
        const small = t.cache.get(recipe('small'));
        t.bakes[1].on({ type: 'meta', meta: meta(24), base: null, over: null });
        t.bakes[1].on({ type: 'frame', i: 0, svg: 'f0', box: [0, 0, 20, 30] });
        expect(small.scale).toBe(2);
    });

    it('stops baking a clip nobody looks at when another starts, and starts it again when asked', async () => {
        const t = setup();
        const a = t.cache.get(recipe('a'));
        t.cache.get(recipe('b'));
        expect(t.bakes[0].cancelled).toBe(true);
        expect(a.status).toBe('stopped');
        // one being watched keeps baking
        const c = t.cache.get(recipe('c'));
        const off = t.cache.subscribe(c.key, () => {});
        t.cache.get(recipe('d'));
        expect(t.bakes[2].cancelled).toBe(false);
        off();
        t.cache.get(recipe('a'));
        expect(t.bakes).toHaveLength(5);
        expect(t.cache.peek(a.key)!.status).toBe('baking');
    });

    it('over budget, idle clips go first, the least recently used one first; one in use stays', async () => {
        const t = setup({ budget: 4000, maxScale: 1 });
        const a = t.cache.get(recipe('a'));
        t.feed(0, 4, {}, false);
        await settle();
        expect(t.cache.peek(a.key)).toBeTruthy();
        const b = t.cache.get(recipe('b'));
        const off = t.cache.subscribe(b.key, () => {});
        t.feed(1, 6, {}, false);
        await t.cache.whenReady(recipe('b'), 'all');
        expect(t.cache.peek(a.key)).toBeUndefined();
        expect(t.cache.peek(b.key)!.ready).toBe(6);
        off();
    });

    it('never drops the clip it is drawing, even over budget with nobody watching', async () => {
        const t = setup({ budget: 100, maxScale: 1 });
        const a = t.cache.get(recipe('a'));
        t.feed(0, 3, {}, false);
        for (let i = 0; i < 5; i++) await settle();
        expect(t.cache.peek(a.key)?.ready).toBe(3);
    });

    it('a clip that cannot be baked resolves to null', async () => {
        const t = setup();
        const p = t.cache.whenReady(recipe('x'), 'first');
        t.bakes[0].on({ type: 'error', message: 'no' });
        expect(await p).toBeNull();
    });

    it('paints the place, the nearest drawn frame and the front layer; whole frames hide both layers', async () => {
        const t = setup();
        const r = recipe('p');
        const all = t.cache.whenReady(r, 'all');
        t.feed(0, 3, { fullFrom: 2 });
        const e = (await all)!;
        const calls: unknown[][] = [];
        const ctx = {
            clearRect: (...a: unknown[]) => calls.push(['clear', ...a]),
            drawImage: (...a: unknown[]) => calls.push(['draw', ...a]),
        } as never;
        expect(paintFrame(ctx, e, 1, 2)).toBe(1);
        expect(calls.map((c) => c[0])).toEqual(['clear', 'draw', 'draw', 'draw']);
        expect(calls[2].slice(2)).toEqual([20, 10, 40, 60]);
        calls.length = 0;
        expect(paintFrame(ctx, e, 2, 1)).toBe(2);
        expect(calls.map((c) => c[0])).toEqual(['clear', 'draw']);
        // a frame not drawn yet holds the one before it
        e.frames[1] = undefined;
        expect(nearestFrame(e, 1)).toBe(0);
    });
});
