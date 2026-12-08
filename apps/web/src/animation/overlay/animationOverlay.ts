import type { Canvas, FabricObject, TMat2D } from 'fabric';
import { celIdOf, isCelLayer } from '@/lib/canvas/cels';
import { isLayerVisible, type DocLayer } from '@/lib/canvas/docLayers';
import { getAnimId, type Tracks } from '../engine';
import { hangs, rigWorldsAt } from '../rig/rigModel';
import {
    GHOST_TINT,
    drawGhosts,
    freeGhosts,
    ghostTimes,
    keyGhostTimes,
    renderGhost,
    type Animated,
    type Ghost,
    type GhostItem,
} from './ghosts';
import { computeMotionPath, drawMotionPath, movesPosition, type MotionPath } from './motionPath';

/**
 * The timeline's board overlay: onion skin and motion paths. Painted by the layer compositor's
 * `paintOverlay` (only on the editor's own canvas element, so never in an export, a thumbnail or a video
 * frame) on a context that is already in scene coordinates. Work is cached: ghosts are rendered again only
 * when the frame, the tracks, the settings, the objects or the zoom (by about 20 %) change; paths only when
 * the tracks, the frame rate or the objects change. A render that changes nothing of that only blits.
 */
export interface OnionSkinOptions {
    on: boolean;
    count: number;
    step: number;
    opacity: number;
    /** every `step` frames (default) or at the keyframes and drawing starts */
    mode?: 'frames' | 'keys';
    outline?: boolean;
    before?: string;
    after?: string;
}

export interface OverlayInput {
    canvas: Canvas;
    /** the page's layers: drawings of frame-by-frame layers ghost too */
    layers?: DocLayer[];
    tracks: Tracks;
    time: number;
    fps: number;
    duration: number;
    /** playing or exporting: no ghosts (they would be rendered again every frame) */
    busy: boolean;
    onionSkin: OnionSkinOptions;
    motionPath: boolean;
}

const NO_LAYERS: DocLayer[] = [];

/** Shown itself, and not on a hidden page layer (BUG-248). */
function isShown(obj: FabricObject, layers: DocLayer[]): boolean {
    if (obj.visible === false) return false;
    const id = (obj as { layerId?: string }).layerId;
    return !layers.some((l) => l.id === id) || isLayerVisible(layers, id!);
}

/** Animated objects on the board: tracks that are not muted, with keyframes, whose object is shown. */
export function animatedObjects(
    canvas: Canvas,
    tracks: Tracks,
    layers: DocLayer[] = NO_LAYERS,
): Animated[] {
    const ids = Object.keys(tracks);
    if (!ids.length) return [];
    const out: Animated[] = [];
    for (const obj of canvas.getObjects()) {
        const id = getAnimId(obj);
        const track = id ? tracks[id] : undefined;
        if (track && !track.muted && track.keyframes.length && isShown(obj, layers))
            out.push({ obj, track });
    }
    return out;
}

/**
 * What may ghost: the animated objects, and the drawings of shown frame-by-frame layers (every cel, the ones
 * hidden now included: the ghost of another time shows them).
 */
export function ghostItems(canvas: Canvas, tracks: Tracks, layers: DocLayer[]): GhostItem[] {
    const animated = animatedObjects(canvas, tracks, layers);
    const objects = canvas.getObjects();
    const cels = new Map(
        layers.filter((l) => isCelLayer(l) && isLayerVisible(layers, l.id)).map((l) => [l.id, l]),
    );
    const rigged = objects.some(hangs);
    if (!cels.size && !rigged) return animated;
    const byObj = new Map<object, GhostItem>(animated.map((a) => [a.obj, { ...a }]));
    for (const obj of objects) {
        const layer = cels.get((obj as { layerId?: string }).layerId ?? '');
        const id = celIdOf(obj);
        if (!layer?.cels || !id || !layer.cels.some((c) => c.id === id)) continue;
        const item = byObj.get(obj) ?? { obj };
        item.cel = { cels: layer.cels, id };
        byObj.set(obj, item);
    }
    if (rigged) {
        // one pose of the whole rig per ghost time, shared by its bones
        const poses = new Map<number, Map<string, TMat2D>>();
        const poseAt = (t: number) => {
            let m = poses.get(t);
            if (!m) poses.set(t, (m = rigWorldsAt(objects, tracks, t)));
            return m;
        };
        for (const obj of objects) {
            const id = getAnimId(obj);
            if (!id || !hangs(obj) || !isShown(obj, layers)) continue;
            const item = byObj.get(obj) ?? { obj };
            item.rigAt = (t) => poseAt(t).get(id);
            byObj.set(obj, item);
        }
    }
    return [...byObj.values()];
}

const sameKey = (a: unknown[], b: unknown[]) =>
    a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

export function createAnimationOverlay(
    createBuffer: () => HTMLCanvasElement = () => document.createElement('canvas'),
) {
    let ghostKey: unknown[] = [];
    let ghosts: Ghost[] = [];
    let pathKey: unknown[] = [];
    let paths: MotionPath[] = [];

    const dropGhosts = () => {
        freeGhosts(ghosts);
        ghosts = [];
        ghostKey = [];
    };

    /** Frees every cached bitmap and path (overlay turned off, timeline closed). */
    const release = () => {
        dropGhosts();
        paths = [];
        pathKey = [];
    };

    /** Up to `count` ghosts on each side, nearest first and faintest farthest; times showing nothing new are skipped. */
    const paintSides = (free: GhostItem[], s: OverlayInput, scale: number) => {
        const o = s.onionSkin;
        const sides =
            o.mode === 'keys'
                ? keyGhostTimes(s.time, free)
                : (['before', 'after'] as const).reduce(
                      (acc, side) => {
                          acc[side] = ghostTimes(s.time, { ...o, fps: s.fps, duration: s.duration })
                              .filter((g) => g.side === side)
                              .map((g) => g.time);
                          return acc;
                      },
                      { before: [] as number[], after: [] as number[] },
                  );
        for (const side of ['before', 'after'] as const) {
            const style = { tint: o[side] ?? GHOST_TINT[side], outline: !!o.outline };
            let shown = 0;
            for (const time of sides[side]) {
                if (shown >= o.count) break;
                const alpha = o.opacity * (1 - (shown / o.count) * 0.5);
                const g = renderGhost(
                    free,
                    { time, side, alpha },
                    s.time,
                    scale,
                    createBuffer,
                    style,
                );
                if (g) {
                    ghosts.push(g);
                    shown++;
                }
            }
        }
    };

    const paint = (ctx: CanvasRenderingContext2D, s: OverlayInput) => {
        const wantGhosts = s.onionSkin.on && !s.busy;
        if (!s.onionSkin.on) dropGhosts();
        if (!s.motionPath) {
            paths = [];
            pathKey = [];
        }
        if (!wantGhosts && !s.motionPath) return;
        const layers = s.layers ?? NO_LAYERS;
        const all = wantGhosts ? ghostItems(s.canvas, s.tracks, layers) : [];
        const items = wantGhosts
            ? all.filter((i): i is Animated => !!i.track)
            : animatedObjects(s.canvas, s.tracks, layers);
        if (!items.length && !all.length) return;
        const m = ctx.getTransform();
        const scale = Math.hypot(m.a, m.b) || 1;
        const objs = items.map((i) => i.obj);

        if (wantGhosts) {
            const o = s.onionSkin;
            const zoomStep = Math.round(Math.log2(scale) * 4);
            const key: unknown[] = [
                s.tracks,
                layers,
                s.time,
                s.fps,
                s.duration,
                o.count,
                o.step,
                o.opacity,
                o.mode,
                o.outline,
                o.before,
                o.after,
                zoomStep,
            ];
            // no ghost for a text being typed in (swapping its text would move the cursor)
            const free = all.filter((i) => !(i.obj as { isEditing?: boolean }).isEditing);
            key.push(...free.map((i) => i.obj));
            if (!sameKey(key, ghostKey)) {
                dropGhosts();
                ghostKey = key;
                paintSides(free, s, scale);
            }
            drawGhosts(ctx, ghosts);
        }

        if (s.motionPath) {
            const key: unknown[] = [s.tracks, s.fps, layers, ...objs];
            if (!sameKey(key, pathKey)) {
                pathKey = key;
                paths = [];
                for (const { obj, track } of items) {
                    const p = movesPosition(track) ? computeMotionPath(obj, track, s.fps) : null;
                    if (p) paths.push(p);
                }
            }
            for (const p of paths) drawMotionPath(ctx, p, 1 / scale);
        }
    };

    return { paint, release };
}

export type AnimationOverlay = ReturnType<typeof createAnimationOverlay>;
