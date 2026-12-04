import type { Box, ClipMeta } from './bake';
import { recipeKey, type ClipRecipe } from './recipe';

/**
 * The drawn frames of clips (docs/COMBAT_PACK.md §10): how animation tools keep playback light (a "RAM preview"
 * render cache). A worker bakes each frame's SVG; here they become pixels ONE frame per task, with a yield between,
 * so the page never freezes (2026-12-04: placing a clip used to build every frame as Fabric shapes in one task:
 * 2.5–10 s frozen, 6k–49k objects, up to 800 MB). Frames are kept per recipe under a memory budget (least recently
 * used clips go first, never one in use) and drawn at a scale that fits that budget. The studio preview and the
 * clip on the page share them, so placing a clip you previewed costs nothing.
 */
export type Bitmap = CanvasImageSource & { width: number; height: number; close?: () => void };

export type BakeMessage =
    | { type: 'meta'; meta: ClipMeta; base: string | null; over: string | null }
    | { type: 'frame'; i: number; svg: string; box: Box }
    | { type: 'done' }
    | { type: 'error'; message: string };

/** Starts baking a recipe; messages arrive in order (meta, frames 0…n−1, done) until cancelled. */
export type StartBake = (recipe: ClipRecipe, on: (m: BakeMessage) => void) => { cancel(): void };

export interface CacheDeps {
    bake: StartBake;
    /** an SVG drawn at w × h pixels */
    raster: (svg: string, w: number, h: number) => Promise<Bitmap>;
    /** bytes of pixels kept for all clips together */
    budget: number;
    /** the most pixels per page px a clip is drawn at (crisp at 100 % zoom on a sharp screen) */
    maxScale: number;
    /** gives the page a turn between two frames */
    yieldToMain?: () => Promise<void>;
}

export interface ClipEntry {
    key: string;
    recipe: ClipRecipe;
    status: 'baking' | 'ready' | 'error' | 'stopped';
    meta: ClipMeta | null;
    /** pixels per page px of this clip's drawings */
    scale: number;
    base: Bitmap | null;
    over: Bitmap | null;
    frames: (Bitmap | undefined)[];
    boxes: Box[];
    /** how many frames are drawn */
    ready: number;
    bytes: number;
}

type Job =
    | { kind: 'layer'; which: 'base' | 'over'; svg: string }
    | { kind: 'frame'; i: number; svg: string; box: Box };

interface Live {
    entry: ClipEntry;
    jobs: Job[];
    baker: { cancel(): void } | null;
    listeners: Set<() => void>;
    used: number;
    /** SVGs of the place and the front layer, drawn once the scale is known (at frame 0) */
    pending: { base: string | null; over: string | null } | null;
}

const defaultYield = () =>
    new Promise<void>((r) => {
        const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
        if (s?.yield) void s.yield().then(r);
        else setTimeout(r, 0);
    });

export function createFrameCache(deps: CacheDeps) {
    const live = new Map<string, Live>();
    const yieldToMain = deps.yieldToMain ?? defaultYield;
    let clock = 0;
    let running = false;

    const total = () => [...live.values()].reduce((s, l) => s + l.entry.bytes, 0);
    const notify = (l: Live) => l.listeners.forEach((f) => f());
    const free = (e: ClipEntry) => {
        for (const b of [e.base, e.over, ...e.frames]) b?.close?.();
        e.base = e.over = null;
        e.frames = [];
        e.ready = 0;
        e.bytes = 0;
    };

    /** Drops clips nobody shows, the least recently used first, until the drawings fit the budget. */
    function evict(keep: string) {
        const idle = [...live.values()]
            .filter((l) => l.entry.key !== keep && !l.listeners.size)
            .sort((a, b) => a.used - b.used);
        for (const l of idle) {
            if (total() <= deps.budget) return;
            l.baker?.cancel();
            free(l.entry);
            live.delete(l.entry.key);
        }
    }

    /** One budget share per clip: the scale its drawings fit in, from the first frame's size. */
    function pickScale(meta: ClipMeta, box: Box) {
        const share = Math.min(deps.budget / 2, 96 * 2 ** 20);
        const area =
            meta.count * box[2] * box[3] * 1.3 + (meta.width * meta.height * 2) / meta.count;
        const fit = Math.sqrt(share / Math.max(1, area * 4));
        return Math.max(0.5, Math.min(deps.maxScale, fit));
    }

    /** The raster queue: one drawing per task, the clips in use first. */
    async function pump() {
        if (running) return;
        running = true;
        try {
            for (;;) {
                const next = [...live.values()]
                    .filter((l) => l.jobs.length && l.entry.status !== 'stopped')
                    .sort((a, b) => b.listeners.size - a.listeners.size || b.used - a.used)[0];
                if (!next) return;
                const job = next.jobs.shift()!;
                const e = next.entry;
                const s = e.scale;
                try {
                    if (job.kind === 'layer') {
                        const m = e.meta!;
                        const bmp = await deps.raster(job.svg, m.width * s, m.height * s);
                        if (!live.has(e.key)) bmp.close?.();
                        else {
                            e[job.which] = bmp;
                            e.bytes += bmp.width * bmp.height * 4;
                        }
                    } else {
                        const bmp = await deps.raster(job.svg, job.box[2] * s, job.box[3] * s);
                        if (!live.has(e.key)) bmp.close?.();
                        else {
                            e.frames[job.i] = bmp;
                            e.boxes[job.i] = job.box;
                            e.bytes += bmp.width * bmp.height * 4;
                            e.ready++;
                            if (e.meta && e.ready === e.meta.count) e.status = 'ready';
                        }
                    }
                } catch (err) {
                    console.error('[clip] a frame was not drawn', err);
                }
                notify(next);
                evict(e.key);
                await yieldToMain();
            }
        } finally {
            running = false;
        }
    }

    function start(l: Live) {
        const e = l.entry;
        free(e);
        e.status = 'baking';
        e.meta = null;
        l.jobs = [];
        l.pending = null;
        l.baker = deps.bake(e.recipe, (m) => {
            if (!live.has(e.key)) return;
            if (m.type === 'meta') {
                e.meta = m.meta;
                e.frames = new Array(m.meta.count);
                e.boxes = new Array(m.meta.count);
                l.pending = { base: m.base, over: m.over };
            } else if (m.type === 'frame') {
                if (m.i === 0 && e.meta) {
                    e.scale = pickScale(e.meta, m.box);
                    // the poster first: the place, frame 0, the front layer
                    if (l.pending?.base)
                        l.jobs.push({ kind: 'layer', which: 'base', svg: l.pending.base });
                    l.jobs.push({ kind: 'frame', i: 0, svg: m.svg, box: m.box });
                    if (l.pending?.over)
                        l.jobs.push({ kind: 'layer', which: 'over', svg: l.pending.over });
                    l.pending = null;
                } else l.jobs.push({ kind: 'frame', i: m.i, svg: m.svg, box: m.box });
                void pump();
            } else if (m.type === 'error') {
                console.error('[clip] not baked:', m.message);
                e.status = 'error';
                l.baker = null;
                notify(l);
            } else l.baker = null;
        });
    }

    /** The frames of a recipe: drawn already, being drawn, or started now. */
    function get(recipe: ClipRecipe): ClipEntry {
        const key = recipeKey(recipe);
        let l = live.get(key);
        if (!l) {
            const entry: ClipEntry = {
                key,
                recipe,
                status: 'baking',
                meta: null,
                scale: 1,
                base: null,
                over: null,
                frames: [],
                boxes: [],
                ready: 0,
                bytes: 0,
            };
            l = { entry, jobs: [], baker: null, listeners: new Set(), used: 0, pending: null };
            live.set(key, l);
            // a clip nobody looks at any more stops baking (a preview whose settings changed)
            for (const o of live.values())
                if (o !== l && !o.listeners.size && o.entry.status === 'baking') {
                    o.baker?.cancel();
                    o.baker = null;
                    o.jobs = [];
                    o.entry.status = 'stopped';
                }
            start(l);
        } else if (l.entry.status === 'stopped') start(l);
        l.used = ++clock;
        return l.entry;
    }

    /** Calls `fn` whenever more of this clip is drawn (or it fails). The clip is kept while anyone listens. */
    function subscribe(key: string, fn: () => void): () => void {
        const l = live.get(key);
        if (!l) return () => {};
        l.listeners.add(fn);
        return () => l.listeners.delete(fn);
    }

    /** Resolves when the poster (place, frame 0, front layer) or every frame is drawn; null when it failed. */
    function whenReady(recipe: ClipRecipe, upTo: 'first' | 'all'): Promise<ClipEntry | null> {
        const e = get(recipe);
        const done = () =>
            e.status === 'error'
                ? 'fail'
                : upTo === 'all'
                  ? e.status === 'ready'
                  : !!e.frames[0] && (!pendingLayer(e) || e.status === 'ready');
        return new Promise((resolve) => {
            const check = () => {
                const d = done();
                if (!d) return false;
                off();
                resolve(d === 'fail' ? null : e);
                return true;
            };
            const off = subscribe(e.key, () => void check());
            check();
        });
    }

    /** true while the place or the front layer of a started clip is still to be drawn */
    const pendingLayer = (e: ClipEntry) => {
        const l = live.get(e.key);
        return !!l && (!!l.pending || l.jobs.some((j) => j.kind === 'layer'));
    };

    return { get, subscribe, whenReady, peek: (key: string) => live.get(key)?.entry, total };
}

export type FrameCache = ReturnType<typeof createFrameCache>;

/** The frame shown for frame `i`: itself when drawn, else the nearest drawn one before it (held), else after. */
export function nearestFrame(e: ClipEntry, i: number): number {
    for (let k = Math.min(i, e.frames.length - 1); k >= 0; k--) if (e.frames[k]) return k;
    for (let k = i + 1; k < e.frames.length; k++) if (e.frames[k]) return k;
    return -1;
}

type Ctx2D = Pick<CanvasRenderingContext2D, 'clearRect' | 'drawImage'>;

/**
 * Paints frame `i` of a clip into a 2D context at `s` pixels per page px: the place, the people, the front layer
 * (a knockout's whole frames hide the place and the front layer). The frame actually drawn, or −1 for none yet.
 */
export function paintFrame(ctx: Ctx2D, e: ClipEntry, i: number, s: number): number {
    const m = e.meta;
    if (!m) return -1;
    const k = nearestFrame(e, i);
    ctx.clearRect(0, 0, m.width * s, m.height * s);
    const whole = k >= m.fullFrom;
    if (!whole && e.base) ctx.drawImage(e.base, 0, 0, m.width * s, m.height * s);
    if (k >= 0) {
        const [x, y, w, h] = e.boxes[k];
        ctx.drawImage(e.frames[k]!, x * s, y * s, w * s, h * s);
    }
    if (!whole && e.over) ctx.drawImage(e.over, 0, 0, m.width * s, m.height * s);
    return k;
}
