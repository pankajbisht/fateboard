import { bakeClip } from './bake';
import type { BakeMessage } from './frameCache';
import type { ClipRecipe } from './recipe';

/**
 * Bakes clips off the page's thread (docs/COMBAT_PACK.md §10): poses, faces, hair and the SVG of every frame, one
 * message per frame, so the page only turns finished SVGs into pixels. Jobs run one after another; a cancelled job
 * stops at its next frame. Started by `clipFrames.ts` (`new Worker(new URL(...))`), one worker for the app.
 */
export type ToWorker =
    { type: 'bake'; job: number; recipe: ClipRecipe } | { type: 'cancel'; job: number };
export type FromWorker = BakeMessage & { job: number };

/** the worker's global (typed here: the webworker lib would retype `window` for the whole app) */
const scope = self as unknown as {
    postMessage(m: FromWorker): void;
    onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
};
const cancelled = new Set<number>();
let queue: Promise<void> = Promise.resolve();
const post = (m: FromWorker) => scope.postMessage(m);
/** a turn for the message queue, so a cancel arrives between two frames */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

async function run(job: number, recipe: ClipRecipe) {
    if (cancelled.delete(job)) return;
    try {
        const baked = bakeClip(recipe);
        if (!baked) {
            post({ job, type: 'error', message: 'the clip no longer fits its scene' });
            return;
        }
        post({ job, type: 'meta', meta: baked.meta, base: baked.base, over: baked.over });
        for (let i = 0; i < baked.meta.count; i++) {
            await breathe();
            if (cancelled.delete(job)) return;
            const f = baked.frame(i);
            post({ job, type: 'frame', i, svg: f.svg, box: f.box });
        }
        post({ job, type: 'done' });
    } catch (err) {
        post({ job, type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
}

scope.onmessage = (e: MessageEvent<ToWorker>) => {
    const m = e.data;
    if (m.type === 'cancel') cancelled.add(m.job);
    else queue = queue.then(() => run(m.job, m.recipe));
};
