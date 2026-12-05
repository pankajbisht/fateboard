import type { Canvas, FabricObject } from 'fabric';
import { setCelTime } from '@/lib/canvas/cels';
import { applyTracksAt, type Tracks } from './engine';
import { applyRigAt } from './rig/rigModel';

/**
 * Clips on the timeline (docs/COMBAT_PACK.md, owner decision Q1: baked, cached drawings): fight, acting and
 * character clips. Since 2026-12-04 a clip is one image that paints the drawn frame for time t
 * (`scene/clips/board.ts`, `__clipShow`); clips saved before hold one drawing per frame and only the one for t is
 * visible. Stepped, no allocation per frame. Runs wherever the timeline is applied (scrub, play, video / GIF export).
 */
interface ClipTiming {
    start: number;
    fps: number;
    count: number;
    first: number;
    /** the over-the-fighters layer (−1: none) and the first whole frame (it is hidden from there on) */
    over: number;
    fullFrom: number;
    /** one image paints the frame (no child per frame) */
    raster: boolean;
}

/** what the clip's page object adds at runtime (`scene/clips/board.ts`) */
type Live = { __clipShow?: (frame: number) => boolean; __clipReady?: () => Promise<boolean> };

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The clip timing on a page object, or null for any other object (or broken data). */
export function clipTiming(obj: unknown): ClipTiming | null {
    const raw = (obj as { fightClip?: Record<string, unknown> } | null)?.fightClip;
    if (!raw || typeof raw !== 'object') return null;
    const { start, fps, count, first } = raw;
    if (!finite(start) || !finite(fps) || !finite(count) || !finite(first)) return null;
    if (fps <= 0 || count < 1) return null;
    const over = finite(raw.over) ? Math.floor(raw.over) : -1;
    const fullFrom = finite(raw.fullFrom) ? Math.floor(raw.fullFrom) : Math.floor(count);
    return {
        start,
        fps,
        count: Math.floor(count),
        first: Math.max(0, Math.floor(first)),
        over,
        fullFrom,
        raster: raw.raster === true,
    };
}

/** The clip frame shown at time t (ms): held on the first before the start and on the last after the end. */
export const clipFrameAt = (c: ClipTiming, t: number) =>
    Math.min(c.count - 1, Math.max(0, Math.floor(((t - c.start) / 1000) * c.fps)));

/** Shows each clip's frame for time t. True when anything changed (the caller renders once). */
export function applyClipsAt(canvas: Canvas, t: number): boolean {
    let changed = false;
    for (const o of canvas.getObjects()) {
        const c = clipTiming(o);
        if (!c) continue;
        const frame = clipFrameAt(c, t);
        if (c.raster) {
            // painted from the drawn frames; before they are back after a load, the poster stays
            if ((o as Live).__clipShow?.(frame)) changed = true;
            continue;
        }
        const kids = (o as FabricObject & { getObjects?: () => FabricObject[] }).getObjects?.();
        if (!kids) continue;
        const show = c.first + frame;
        let dirty = false;
        const overKid = c.over >= 0 ? kids[c.over] : undefined;
        if (overKid && overKid.visible !== frame < c.fullFrom) {
            overKid.visible = frame < c.fullFrom;
            dirty = true;
        }
        for (let i = c.first; i < Math.min(kids.length, c.first + c.count); i++) {
            const visible = i === show;
            if (kids[i].visible !== visible) {
                kids[i].visible = visible;
                dirty = true;
            }
        }
        if (dirty) {
            o.set({ dirty: true });
            changed = true;
        }
    }
    return changed;
}

/** The timeline at time t: the drawings exposed, keyframed tracks, rigged bones on their parents, fight clips. */
export function applyTimelineAt(canvas: Canvas, tracks: Tracks, t: number, updateCoords = true) {
    setCelTime(canvas, t); // the drawings of frame-by-frame layers shown at t (lib/canvas/cels)
    applyTracksAt(canvas, tracks, t, updateCoords);
    applyRigAt(canvas.getObjects(), tracks, t, updateCoords);
    applyClipsAt(canvas, t);
}

/**
 * Resolves when every clip on the canvas has all its frames drawn (a video or GIF export draws each frame once and
 * cannot wait inside). Clips still loading their frames are waited for too.
 */
export async function clipsReady(canvas: Canvas): Promise<void> {
    await Promise.all(
        canvas
            .getObjects()
            .filter((o) => clipTiming(o)?.raster)
            .map((o) => (o as Live).__clipReady?.() ?? Promise.resolve(true)),
    );
}
