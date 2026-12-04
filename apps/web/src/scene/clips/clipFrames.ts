import { bakeClip } from './bake';
import { createFrameCache, type Bitmap, type FrameCache, type StartBake } from './frameCache';
import type { FromWorker, ToWorker } from './clips.worker';

/**
 * The app's one cache of drawn clip frames (docs/COMBAT_PACK.md §10), shared by the studio preview and the clips on
 * the page: a worker bakes, the page draws one frame per task. Without workers (old browsers) the baking runs here,
 * still a frame per task.
 */

/** An SVG drawn at w × h pixels, as a bitmap (the browser decodes the SVG off the script's way). */
export async function rasterSvg(svg: string, w: number, h: number): Promise<Bitmap> {
    const cw = Math.max(1, Math.round(w));
    const ch = Math.max(1, Math.round(h));
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        await img.decode();
        if (typeof OffscreenCanvas !== 'undefined') {
            const c = new OffscreenCanvas(cw, ch);
            c.getContext('2d')?.drawImage(img, 0, 0, cw, ch);
            return c.transferToImageBitmap();
        }
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        c.getContext('2d')?.drawImage(img, 0, 0, cw, ch);
        return c;
    } finally {
        URL.revokeObjectURL(url);
    }
}

function workerBake(): StartBake {
    let worker: Worker | null = null;
    let next = 1;
    const handlers = new Map<number, (m: FromWorker) => void>();
    const ensure = () => {
        if (worker) return worker;
        worker = new Worker(new URL('./clips.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<FromWorker>) => handlers.get(e.data.job)?.(e.data);
        worker.onerror = (e) => {
            console.error('[clip] worker failed', e.message);
            for (const [job, h] of handlers) h({ job, type: 'error', message: 'worker failed' });
            handlers.clear();
            worker?.terminate();
            worker = null;
        };
        return worker;
    };
    return (recipe, on) => {
        const job = next++;
        handlers.set(job, (m) => {
            if (m.type === 'done' || m.type === 'error') handlers.delete(job);
            on(m);
        });
        ensure().postMessage({ type: 'bake', job, recipe } satisfies ToWorker);
        return {
            cancel() {
                handlers.delete(job);
                worker?.postMessage({ type: 'cancel', job } satisfies ToWorker);
            },
        };
    };
}

/** Baking on the page's thread, a frame per task (no workers, tests). */
export const inlineBake: StartBake = (recipe, on) => {
    let stop = false;
    void (async () => {
        const turn = () => new Promise((r) => setTimeout(r, 0));
        await turn();
        try {
            const baked = bakeClip(recipe);
            if (stop) return;
            if (!baked) return on({ type: 'error', message: 'the clip no longer fits its scene' });
            on({ type: 'meta', meta: baked.meta, base: baked.base, over: baked.over });
            for (let i = 0; i < baked.meta.count; i++) {
                await turn();
                if (stop) return;
                const f = baked.frame(i);
                on({ type: 'frame', i, svg: f.svg, box: f.box });
            }
            on({ type: 'done' });
        } catch (err) {
            on({ type: 'error', message: err instanceof Error ? err.message : String(err) });
        }
    })();
    return {
        cancel() {
            stop = true;
        },
    };
};

let cache: FrameCache | null = null;

export function clipFrames(): FrameCache {
    if (cache) return cache;
    const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
    cache = createFrameCache({
        bake: typeof Worker !== 'undefined' ? workerBake() : inlineBake,
        raster: rasterSvg,
        // a 4 GB phone keeps less (docs/PERFORMANCE_AUDIT.md: memory budgets)
        budget: (memory <= 4 ? 128 : 320) * 2 ** 20,
        maxScale: Math.min(2, Math.max(1, (globalThis.devicePixelRatio || 1) * 0.75)),
    });
    return cache;
}

/** Tests: a cache with fakes in place of the worker and the rasterizer. */
export function setClipFramesForTests(c: FrameCache | null) {
    cache = c;
}
