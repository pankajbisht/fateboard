import type { FabricObject, TMat2D } from 'fabric';
import { exposedCel, type Cel } from '@/lib/canvas/cels';
import { sampleTrack, type PropValues, type Track } from '../engine';
import { near, setWorld } from '../rig/rigModel';
import { captureLook, putBackLook, toScene, showSample } from './objectLook';

/**
 * Onion skin: the frames before (red) and after (green) the playhead, drawn faintly over the board. Each
 * ghost is rendered once into its own small bitmap in scene coordinates (only the box the moving objects
 * cover), so panning only redraws the bitmaps; a new frame, an edit or a big zoom change renders them again.
 * v2 (ROADMAP F4 9c): drawings of frame-by-frame layers ghost too (the drawing shown at the ghost time, when it
 * is not the one shown now), colours are the user's, and a ghost can be an outline (fills hollowed out, lines
 * kept) so it never hides the drawing under it. Bones of a cut-out rig (9d) ghost where their parent swings them.
 */
export interface GhostTime {
    time: number;
    side: 'before' | 'after';
    alpha: number;
}

export interface Ghost {
    canvas: HTMLCanvasElement;
    /** scene box the bitmap covers */
    x: number;
    y: number;
    w: number;
    h: number;
    alpha: number;
}

export interface Animated {
    obj: FabricObject;
    track: Track;
}

/** An object that may ghost: animated by a track, drawn on a cel of a frame-by-frame layer, or both. */
export interface GhostItem {
    obj: FabricObject;
    track?: Track;
    cel?: { cels: Cel[]; id: string };
    /** a bone of a cut-out rig: where it is at a time (its parent's swing included) */
    rigAt?: (t: number) => TMat2D | undefined;
}

export interface GhostStyle {
    tint: string;
    outline: boolean;
}

export const GHOST_TINT = { before: '#ef4444', after: '#16a34a' } as const;
/** Inner edge kept by an outline ghost, in bitmap px. */
const OUTLINE_PX = 2;
const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
] as const;
/** How strongly the tint covers the ghost's own colours (details stay readable). */
const TINT_STRENGTH = 0.6;
/** Pixel cap per ghost bitmap; past it the bitmap is rendered at a lower resolution. */
export const MAX_GHOST_PX = 4_000_000;

/**
 * Ghost times around `t`: `count` on each side, `step` frames apart, inside the timeline. Farther ghosts
 * are fainter (down to half the opacity).
 */
export function ghostTimes(
    t: number,
    o: { fps: number; duration: number; count: number; step: number; opacity: number },
): GhostTime[] {
    const frame = 1000 / o.fps;
    const out: GhostTime[] = [];
    for (let i = 1; i <= o.count; i++) {
        const alpha = o.opacity * (1 - ((i - 1) / o.count) * 0.5);
        const d = i * o.step * frame;
        if (t - d >= 0) out.push({ time: Math.round(t - d), side: 'before', alpha });
        if (t + d <= o.duration) out.push({ time: Math.round(t + d), side: 'after', alpha });
    }
    return out;
}

export function sameSample(a: PropValues, b: PropValues): boolean {
    const ka = Object.keys(a) as (keyof PropValues)[];
    if (ka.length !== Object.keys(b).length) return false;
    return ka.every((k) => a[k] === b[k]);
}

/** Scene box of the objects as they look now. */
function sceneBox(items: GhostItem[]) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const { obj } of items) {
        const r = obj.getBoundingRect();
        minX = Math.min(minX, r.left);
        minY = Math.min(minY, r.top);
        maxX = Math.max(maxX, r.left + r.width);
        maxY = Math.max(maxY, r.top + r.height);
    }
    return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

/** Keeps only the edges of what is painted: the paint minus itself shrunk by `r` px (thin lines stay whole). */
function hollow(canvas: HTMLCanvasElement, r: number, createBuffer: () => HTMLCanvasElement) {
    const inner = createBuffer();
    inner.width = canvas.width;
    inner.height = canvas.height;
    const i = inner.getContext('2d');
    const b = canvas.getContext('2d');
    if (!i || !b) return;
    i.drawImage(canvas, 0, 0);
    i.globalCompositeOperation = 'destination-in';
    for (const [dx, dy] of DIRS) i.drawImage(canvas, dx * r, dy * r);
    b.globalCompositeOperation = 'destination-out';
    b.drawImage(inner, 0, 0);
    b.globalCompositeOperation = 'source-over';
    inner.width = 0;
    inner.height = 0;
}

/** Draws the objects (shown at the ghost time) into a new tinted bitmap over their scene box. */
function paintGhost(
    items: GhostItem[],
    style: GhostStyle,
    scale: number,
    createBuffer: () => HTMLCanvasElement,
) {
    const box = sceneBox(items);
    if (!box) return null;
    const pad = 2 / scale; // antialiasing and hairline strokes
    const x = box.minX - pad;
    const y = box.minY - pad;
    const w = box.maxX - box.minX + 2 * pad;
    const h = box.maxY - box.minY + 2 * pad;
    if (!(w > 0 && h > 0)) return null;
    const s = Math.min(scale, Math.sqrt(MAX_GHOST_PX / (w * h)));
    const canvas = createBuffer();
    canvas.width = Math.max(1, Math.ceil(w * s));
    canvas.height = Math.max(1, Math.ceil(h * s));
    const b = canvas.getContext('2d');
    if (!b) return null;
    b.setTransform(s, 0, 0, s, -x * s, -y * s);
    for (const { obj } of items) obj.render(b);
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalCompositeOperation = 'source-atop';
    b.globalAlpha = TINT_STRENGTH;
    b.fillStyle = style.tint;
    b.fillRect(0, 0, canvas.width, canvas.height);
    b.globalCompositeOperation = 'source-over';
    b.globalAlpha = 1;
    if (style.outline) hollow(canvas, OUTLINE_PX, createBuffer);
    return { canvas, x, y, w, h };
}

/** True when the item is part of the picture at `t` (a drawing that is not exposed is not). */
const shownAt = (i: GhostItem, t: number) => !i.cel || exposedCel(i.cel.cels, t)?.id === i.cel.id;

/**
 * Renders what looks different at `at.time` than at `now` (an object that moved, a drawing that is not the one
 * shown now) into one tinted bitmap. `scale` = device px per scene unit of the board (the bitmap is as sharp as
 * the board).
 */
export function renderGhost(
    items: GhostItem[],
    at: GhostTime,
    now: number,
    scale: number,
    createBuffer: () => HTMLCanvasElement,
    style: GhostStyle = { tint: GHOST_TINT[at.side], outline: false },
): Ghost | null {
    // bones first, before anything is moved: where the rig puts them at the ghost time
    const bones = new Map(items.map((i) => [i, i.rigAt?.(at.time)]));
    const moved = (i: GhostItem) => {
        const world = bones.get(i);
        if (world && !near(world, i.obj.calcTransformMatrix())) return true;
        return !!i.track && !sameSample(sampleTrack(i.track, at.time), sampleTrack(i.track, now));
    };
    const moving = items.filter((i) => shownAt(i, at.time) && (!shownAt(i, now) || moved(i)));
    if (!moving.length) return null;
    // one pass: show every animated object at the ghost time, measure, draw, then always put them back
    const back = moving.map((i) => toScene(i.obj));
    const posed = moving.filter((i) => i.track || bones.get(i));
    const looks = posed.map(({ obj }) => captureLook(obj));
    try {
        for (const i of posed) {
            if (i.track) showSample(i.obj, i.track, at.time);
            const world = bones.get(i);
            if (world) setWorld(i.obj, world);
        }
        const g = paintGhost(moving, style, scale, createBuffer);
        return g ? { ...g, alpha: at.alpha } : null;
    } finally {
        posed.forEach(({ obj }, i) => putBackLook(obj, looks[i]));
        back.forEach((put) => put());
    }
}

/**
 * Keys mode: the keyframe times and drawing starts on each side of `t`, nearest first (the painter keeps the
 * first `count` that show something).
 */
export function keyGhostTimes(t: number, items: GhostItem[]) {
    const times = new Set<number>();
    const celLists = new Set<Cel[]>();
    for (const i of items) {
        if (i.track) for (const k of i.track.keyframes) times.add(k.time);
        if (i.cel) celLists.add(i.cel.cels);
    }
    for (const cels of celLists) for (const c of cels) times.add(c.time);
    const all = [...times].sort((a, b) => a - b);
    return {
        before: all.filter((x) => x < t - 0.5).reverse(),
        after: all.filter((x) => x > t + 0.5),
    };
}

/** Draws ghost bitmaps on a context that is in scene coordinates (the board's own render). */
export function drawGhosts(ctx: CanvasRenderingContext2D, ghosts: Ghost[]) {
    for (const g of ghosts) {
        ctx.save();
        ctx.globalAlpha = g.alpha;
        ctx.drawImage(g.canvas, g.x, g.y, g.w, g.h);
        ctx.restore();
    }
}

/** Frees the bitmaps' memory now (a 0 × 0 canvas), instead of when they are collected. */
export function freeGhosts(ghosts: Ghost[]) {
    for (const g of ghosts) {
        g.canvas.width = 0;
        g.canvas.height = 0;
    }
}
