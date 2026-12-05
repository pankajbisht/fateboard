import * as fabric from 'fabric';
import { frameGroup, swapFrameDrawing } from '@/lib/canvas/frameGroup';
import { nearestFrame, paintFrame, type ClipEntry, type FrameCache } from './frameCache';
import { readClipRecipe, type ClipRecipe } from './recipe';

export { readClipRecipe };
export type {
    ActingClipRecipe,
    CharacterClipRecipe,
    CharacterKeysClipRecipe,
    ClipRecipe,
    FightClipRecipe,
} from './recipe';

/**
 * A clip on a page (docs/COMBAT_PACK.md §8 and §10): one frame-sized group holding ONE image that shows the frame
 * for the timeline's time, painted from the drawn frames in `frameCache.ts` (2026-12-04: it held a Fabric drawing
 * per frame, 6k–49k objects built in one frozen task). `fightClip` (in CUSTOM_PROPS) carries the timing and the
 * recipe; the image saves as a small poster (frame 0, at page size), never the live pixels, so undo steps and
 * autosaves stay light. After a load the poster shows until the frames are drawn again from the recipe. Clips saved
 * before (a vector drawing per frame) are turned into this on load. The only Fabric file of src/scene/clips.
 */
export interface FightClipData {
    name: string;
    /** timeline time (ms) of the first frame, drawings per second, how many */
    start: number;
    fps: number;
    count: number;
    /** impact frames */
    hits: number[];
    /** vector clips (before 2026-12-04): the first frame child, the over-layer child (−1: none), first whole frame */
    first: number;
    over: number;
    fullFrom: number;
    /** one image shows the frame (the timeline calls `__clipShow`) */
    raster?: true;
    recipe?: ClipRecipe;
}

/** runtime only (never saved) */
export interface ClipRuntime {
    /** shows frame n; true when the picture changed (the caller renders once) */
    __clipShow?: (frame: number) => boolean;
    /** the frame on screen (−1: the poster) */
    __clipFrame?: number;
    /** resolves when every frame is drawn (video export waits for it) */
    __clipReady?: () => Promise<boolean>;
}
type ClipGroup = fabric.Group & { fightClip?: FightClipData } & ClipRuntime;

/** a 1 × 1 transparent PNG: the poster where the browser cannot encode one (tests) */
const BLANK =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * Frame 0 as a small WebP (what the save keeps), at page size or the live picture's size when that is smaller (a
 * loaded image keeps the live picture's width and height, and Fabric crops a bigger picture instead of fitting it).
 */
function posterOf(e: ClipEntry): string {
    const m = e.meta!;
    const s = Math.min(1, e.scale);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(m.width * s));
    c.height = Math.max(1, Math.round(m.height * s));
    const ctx = c.getContext('2d');
    if (ctx) paintFrame(ctx, e, 0, s);
    const url = c.toDataURL?.('image/webp', 0.85);
    return typeof url === 'string' && url.startsWith('data:image/') ? url : BLANK;
}

/** The live picture: a canvas the size of the clip at the cache's scale, behind the image. */
function screenFor(e: ClipEntry) {
    const m = e.meta!;
    const screen = document.createElement('canvas');
    screen.width = Math.max(1, Math.round(m.width * e.scale));
    screen.height = Math.max(1, Math.round(m.height * e.scale));
    return screen;
}

function liveImage(e: ClipEntry, screen: HTMLCanvasElement) {
    const m = e.meta!;
    return new fabric.FabricImage(screen, {
        originX: 'center',
        originY: 'center',
        left: m.width / 2,
        top: m.height / 2,
        scaleX: m.width / screen.width,
        scaleY: m.height / screen.height,
    });
}

/** Ties the group to the cache: the timeline shows frames, frames that arrive later are painted in. */
function bind(
    group: ClipGroup,
    img: fabric.FabricImage,
    screen: HTMLCanvasElement,
    recipe: ClipRecipe,
    key: string,
    cache: FrameCache,
    poster: string,
) {
    const width = (cache.peek(key)?.meta ?? { width: screen.width }).width;
    const ctx = screen.getContext('2d');
    let wanted = 0;
    let shown = -2;
    const entry = () => cache.peek(key) ?? cache.get(recipe);
    const draw = (frame: number) => {
        wanted = frame;
        const e = entry();
        const k = e.meta ? nearestFrame(e, frame) : -1;
        // nothing new: the screen keeps its picture (even when the cache let the frames go)
        if (k < 0 || k === shown || !ctx) return false;
        paintFrame(ctx, e, frame, screen.width / width);
        shown = k;
        group.__clipFrame = k;
        img.set({ dirty: true });
        group.set({ dirty: true });
        return true;
    };
    // the save keeps the poster, never the live pixels (snapshots and autosaves stay small)
    (img as unknown as { getSrc: () => string }).getSrc = () => poster;
    let off: (() => void) | null = null;
    const more = () => {
        const e = entry();
        if (!group.canvas || !e.meta || nearestFrame(e, wanted) === shown) return;
        if (draw(wanted)) group.canvas.requestRenderAll();
    };
    const listen = () => {
        off?.();
        entry();
        off = cache.subscribe(key, more);
    };
    listen();
    // off the page (deleted, or an undo replaced it) the clip no longer holds its frames in memory
    group.on('removed', () => {
        off?.();
        off = null;
    });
    group.on('added', () => {
        if (off) return;
        listen();
        more();
    });
    group.__clipShow = draw;
    group.__clipReady = async () => !!(await cache.whenReady(recipe, 'all'));
    draw(0);
}

/** The page object of a clip, once its poster is drawn (null when the recipe cannot be baked). */
export async function buildClipObject(
    recipe: ClipRecipe,
    name: string,
    start: number,
    cache: FrameCache,
): Promise<fabric.Group | null> {
    const e = await cache.whenReady(recipe, 'first');
    if (!e?.meta) return null;
    const m = e.meta;
    const screen = screenFor(e);
    const img = liveImage(e, screen);
    const group = frameGroup([img], m.width, m.height) as ClipGroup;
    group.fightClip = {
        name,
        start: Math.max(0, Math.round(start)),
        fps: m.fps,
        count: m.count,
        hits: m.hits,
        first: 0,
        over: -1,
        fullFrom: m.count,
        raster: true,
        recipe: JSON.parse(JSON.stringify(recipe)) as ClipRecipe,
    };
    bind(group, img, screen, recipe, e.key, cache, posterOf(e));
    group.set({ name } as Partial<fabric.FabricObject>);
    return group;
}

/**
 * A clip loaded from a save (undo, redo, page switch, reload, a copy) gets its live image back; a clip saved before
 * 2026-12-04 (a vector drawing per frame) becomes one. Its poster shows meanwhile. True when it changed (the caller
 * shows the frame for the playhead and renders). Never throws.
 */
export async function restoreClip(target: fabric.Group, cache: FrameCache): Promise<boolean> {
    const group = target as ClipGroup;
    const data = group.fightClip;
    if (group.__clipShow || !data) return false;
    const recipe = readClipRecipe(data.recipe);
    if (!recipe) return false;
    try {
        group.__clipReady = async () => !!(await cache.whenReady(recipe, 'all'));
        const e = await cache.whenReady(recipe, 'first');
        if (!e?.meta || group.__clipShow) return false;
        const screen = screenFor(e);
        const kids = group.getObjects();
        if (data.raster && kids.length === 1 && kids[0] instanceof fabric.FabricImage) {
            const img = kids[0];
            const poster = img.getSrc();
            img.setElement(screen);
            img.set({ scaleX: e.meta.width / screen.width, scaleY: e.meta.height / screen.height });
            bind(group, img, screen, recipe, e.key, cache, poster || posterOf(e));
        } else {
            // an older vector clip: one image in place of its drawings
            const img = liveImage(e, screen);
            swapFrameDrawing(group, frameGroup([img], e.meta.width, e.meta.height));
            group.fightClip = {
                ...data,
                fps: e.meta.fps,
                count: e.meta.count,
                first: 0,
                over: -1,
                fullFrom: e.meta.count,
                raster: true,
            };
            bind(group, img, screen, recipe, e.key, cache, posterOf(e));
        }
        group.set({ dirty: true });
        return true;
    } catch (err) {
        console.error('[clip] not restored', err);
        return false;
    }
}
