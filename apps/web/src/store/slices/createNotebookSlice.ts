import * as fabric from 'fabric';
import type { SliceCreator } from '../types';
import { baseTransform } from '@/lib/canvas/deepZoom';
import {
    DEFAULT_GRID_PREFS,
    clampGridSize,
    gridModeFor,
    gridSnapSteps,
    isGridStyle,
    type GridPrefs,
    type GridStyle,
} from '@/lib/canvas/grid';
import { paintGridStyle } from '@/lib/canvas/gridPainters';
import { paintGuides } from '@/lib/canvas/snapGuidePainter';
import {
    NO_SNAP,
    axisGuides,
    bestSnap,
    edgeSnap,
    type Axis,
    type Box,
    type Guide,
    type Reference,
} from '@/lib/canvas/snapLines';
import { spacingSnap } from '@/lib/canvas/spacingSnap';
import type { RulerGuides } from '@/lib/document/rulerGuides';

/* -------------------------------------------------------------------------- */
/*                                    Types                                   */
/* -------------------------------------------------------------------------- */

export interface NotebookSlice {
    gridEnabled: boolean;
    /** Cell size of the current board mode (mirror of `settings.grid[mode].size`). */
    gridSize: number;
    /** Grid look of the current board mode (mirror of `settings.grid[mode].style`). */
    gridStyle: GridStyle;

    /** Master switch for all snapping (grid + objects). */
    snapEnabled: boolean;
    /** Snap to edges / centres of other objects ("smart guides"). */
    snapToObjects: boolean;
    /** Snap distance in SCREEN pixels (converted to canvas units using zoom). */
    snapThreshold: number;

    setGridEnabled: (enabled: boolean) => void;
    toggleGrid: () => void;
    /** Saved per board mode in Settings (clamped to 4–200 px). */
    setGridSize: (size: number) => void;
    /** Saved per board mode in Settings. */
    setGridStyle: (style: GridStyle) => void;

    setSnapEnabled: (enabled: boolean) => void;
    toggleSnap: () => void;
    setSnapToObjects: (enabled: boolean) => void;
    toggleSnapToObjects: () => void;
    setSnapThreshold: (px: number) => void;

    /** Force a redraw of the grid (kept for backwards compatibility). */
    drawGrid: () => void;
}

/** Set `excludeFromSnap = true` on any object that must never snap or be snapped to (node handles, helpers...). */
type SnapTarget = fabric.FabricObject & { excludeFromSnap?: boolean };

/* -------------------------------------------------------------------------- */
/*                                  Constants                                 */
/* -------------------------------------------------------------------------- */

/** Flip to true to log what the snapper sees in the browser console. */
const DEBUG_SNAP = false;

/**
 * true  => grid is painted behind your shapes (like Figma / Illustrator / Photoshop).
 * false => grid is painted on top of everything (use this if your page is a white Rect object
 *          that would otherwise hide the grid).
 */
const GRID_BEHIND_OBJECTS = true;

const DEFAULT_SNAP_THRESHOLD = 8;
const MAX_SNAP_THRESHOLD = 50;
const MAX_REFERENCE_OBJECTS = 1000;

type BoardMode = 'design' | 'whiteboard' | null | undefined;

/** Grid default per mode: on for the whiteboard, off for a design page (a clean page). */
const GRID_ON_BY_DEFAULT: Record<'design' | 'whiteboard', boolean> = {
    design: false,
    whiteboard: true,
};

const LEFT_HANDLES = ['tl', 'ml', 'bl'];
const RIGHT_HANDLES = ['tr', 'mr', 'br'];
const TOP_HANDLES = ['tl', 'mt', 'tr'];
const BOTTOM_HANDLES = ['bl', 'mb', 'br'];
const CORNER_HANDLES = ['tl', 'tr', 'bl', 'br'];

const NO_GRID_STEPS = { x: null, y: null };

/* -------------------------------------------------------------------------- */
/*                                   Helpers                                  */
/* -------------------------------------------------------------------------- */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const mod = (n: number, m: number) => ((n % m) + m) % m;

const hasKey = (event: unknown, key: 'altKey' | 'shiftKey'): boolean =>
    typeof event === 'object' &&
    event !== null &&
    key in event &&
    Boolean((event as MouseEvent)[key]);

const isAxisAligned = (target: fabric.FabricObject) =>
    mod(target.angle ?? 0, 360) === 0 && !target.skewX && !target.skewY;

/**
 * Fabric runs listeners in registration order. Other slices (transform panel, canvas events) also
 * listen to object:moving / object:scaling and copy x/y/size into the store. If they run BEFORE us
 * they store the un-snapped value and later write it back to the canvas, undoing the snap.
 * Moving our listener to the front makes everyone else see the snapped position.
 */
const runFirst = (canvas: fabric.Canvas, eventName: string, handler: unknown) => {
    const registry = (canvas as unknown as { __eventListeners?: Record<string, unknown[]> })
        .__eventListeners;
    const list = registry?.[eventName];
    if (!list) return;
    const index = list.indexOf(handler);
    if (index > 0) {
        list.splice(index, 1);
        list.unshift(handler);
    }
};

/* -------------------------------------------------------------------------- */
/*                                    Slice                                   */
/* -------------------------------------------------------------------------- */

export const createNotebookSlice: SliceCreator<NotebookSlice> = (set, get, store) => {
    // Non-serialisable runtime state lives in the closure, not in the store.
    let attachedCanvas: fabric.Canvas | null = null;
    let detachListeners: (() => void) | null = null;
    let gridPaintedInBackground = false;
    let guides: Guide[] = [];
    let reference: Reference | null = null; // other objects' snap lines, cached for the length of one drag

    /* ------------------------------ Overlay drawing --------------------------- */
    // Grid + guides are painted directly on the canvas context, never as canvas objects or
    // background, so they can't end up in canvas.toJSON() (undo, save, share) and no other
    // slice can overwrite them.

    /** Skip off-screen render passes (PNG/SVG export, thumbnails) so the grid never leaks into exports. */
    const isMainContext = (ctx: CanvasRenderingContext2D, canvas: fabric.Canvas) =>
        ctx.canvas === canvas.getElement();

    /** The chosen grid style (lib/canvas/gridPainters), in CSS-pixel screen space. */
    const paintBoardGrid = (ctx: CanvasRenderingContext2D, canvas: fabric.Canvas) =>
        paintGridStyle(
            ctx,
            {
                vpt: canvas.viewportTransform,
                width: canvas.getWidth(),
                height: canvas.getHeight(),
                pixelRatio: canvas.getRetinaScaling(),
            },
            get().gridStyle,
            get().gridSize,
        );

    /** Runs a paint function in plain CSS-pixel space, whatever the devicePixelRatio / zoom. */
    const withScreenSpace = (
        ctx: CanvasRenderingContext2D,
        canvas: fabric.Canvas,
        paint: () => void,
    ) => {
        ctx.save();
        ctx.setTransform(...baseTransform(canvas)); // CSS-pixel space (+ the deep zoom window, BUG-221)
        paint();
        ctx.restore();
    };

    const onAfterRender = (e: fabric.CanvasEvents['after:render']) => {
        const { canvas, gridEnabled } = get();
        const ctx = e.ctx;
        if (!canvas || !ctx || !isMainContext(ctx, canvas)) return;

        withScreenSpace(ctx, canvas, () => {
            if (gridEnabled && !gridPaintedInBackground) paintBoardGrid(ctx, canvas);
            paintGuides(ctx, canvas, guides);
        });
    };

    /* ------------------------------- Snapping -------------------------------- */

    const guideReference = (): Reference => {
        const guides = (get() as { rulerGuides?: RulerGuides }).rulerGuides;
        return { boxes: [], xs: guides?.x ?? [], ys: guides?.y ?? [] };
    };

    /** Snap lines of every other visible object and ruler guide. Built once per drag, then reused. */
    const getReference = (canvas: fabric.Canvas, target: fabric.FabricObject): Reference => {
        if (reference) return reference;

        const exclude = new Set<fabric.FabricObject>([target]);
        if (target instanceof fabric.ActiveSelection) {
            target.getObjects().forEach((obj) => exclude.add(obj));
        }

        const boxes: Box[] = [];
        for (const obj of canvas.getObjects() as SnapTarget[]) {
            if (boxes.length >= MAX_REFERENCE_OBJECTS) break;
            if (exclude.has(obj) || obj.visible === false || obj.excludeFromSnap) continue;

            const r = obj.getBoundingRect();
            if (![r.left, r.top, r.width, r.height].every(Number.isFinite)) continue;
            if (r.width === 0 && r.height === 0) continue;

            boxes.push({
                left: r.left,
                top: r.top,
                right: r.left + r.width,
                bottom: r.top + r.height,
                cx: r.left + r.width / 2,
                cy: r.top + r.height / 2,
            });
        }

        const ruler = guideReference();
        reference = {
            boxes,
            xs: [...boxes.flatMap((b) => [b.left, b.cx, b.right]), ...ruler.xs],
            ys: [...boxes.flatMap((b) => [b.top, b.cy, b.bottom]), ...ruler.ys],
        };
        return reference;
    };

    /** The snap lines of this drag: the ruler guides always, other objects when that is on. */
    const referenceFor = (canvas: fabric.Canvas, target: fabric.FabricObject): Reference =>
        get().snapToObjects ? getReference(canvas, target) : guideReference();

    const clearGuides = () => {
        const hadGuides = guides.length > 0;
        guides = [];
        reference = null;
        if (hadGuides) get().canvas?.requestRenderAll();
    };

    const onMoving = (e: fabric.CanvasEvents['object:moving']) => {
        const state = get();
        const canvas = state.canvas;
        const target = e.target as SnapTarget | undefined;

        if (
            !canvas ||
            !target ||
            !state.snapEnabled ||
            target.excludeFromSnap ||
            target.group || // a part edited inside its group: it has the group's coordinates
            hasKey(e.e, 'altKey')
        ) {
            guides = [];
            return;
        }

        const ref = referenceFor(canvas, target);
        // the lattice of the grid that is shown (isometric: triangle corners, ruled: rows only)
        const steps = state.gridEnabled
            ? gridSnapSteps(state.gridStyle, state.gridSize)
            : NO_GRID_STEPS;
        if (steps.x === null && steps.y === null && !ref.xs.length && !ref.ys.length) {
            guides = [];
            return;
        }

        const threshold = state.snapThreshold / Math.max(canvas.getZoom(), 0.01);
        target.setCoords(); // Fabric does it after this event: the box was one pointer step old (BUG-298)
        const rect = target.getBoundingRect();

        // Left edge, centre or right edge — whichever is closest to a snap line.
        const xs = [rect.left, rect.left + rect.width / 2, rect.left + rect.width];
        const ys = [rect.top, rect.top + rect.height / 2, rect.top + rect.height];
        let sx = bestSnap(xs, ref.xs, steps.x, threshold);
        let sy = bestSnap(ys, ref.ys, steps.y, threshold);
        // equal gaps to the neighbours in the same row / column: where no edge lines up, or is closer
        const equal = (axis: Axis, now: typeof sx) => {
            const gap = spacingSnap(axis, rect, ref.boxes, threshold);
            return gap && (now.kind !== 'object' || Math.abs(gap.delta) < Math.abs(now.delta))
                ? gap
                : null;
        };
        const gapX = equal('x', sx);
        const gapY = equal('y', sy);
        if (gapX) sx = { delta: gapX.delta, line: null, kind: 'gap' };
        if (gapY) sy = { delta: gapY.delta, line: null, kind: 'gap' };

        if (DEBUG_SNAP)
            console.debug('[snap] moving', { rect, sx, sy, threshold, objects: ref.boxes.length });

        if (sx.delta !== 0 || sy.delta !== 0) {
            target.set({ left: target.left + sx.delta, top: target.top + sy.delta });
            target.setCoords();
        }

        const final: fabric.TBBox = {
            ...rect,
            left: rect.left + sx.delta,
            top: rect.top + sy.delta,
        };
        guides = [
            ...(gapX?.guides ?? []),
            ...(gapY?.guides ?? []),
            ...axisGuides(
                'x',
                xs.map((v) => v + sx.delta),
                final,
                ref.boxes,
                sx,
            ),
            ...axisGuides(
                'y',
                ys.map((v) => v + sy.delta),
                final,
                ref.boxes,
                sy,
            ),
        ];
    };

    const onScaling = (e: fabric.CanvasEvents['object:scaling']) => {
        const state = get();
        const canvas = state.canvas;
        const target = e.target as SnapTarget | undefined;
        const corner = e.transform?.corner;

        if (
            !canvas ||
            !target ||
            !corner ||
            !state.snapEnabled ||
            target.excludeFromSnap ||
            target.group || // a part edited inside its group: it has the group's coordinates
            hasKey(e.e, 'altKey') ||
            canvas.centeredScaling ||
            !isAxisAligned(target) // rotated / skewed objects: skip (keeps the maths exact)
        ) {
            guides = [];
            return;
        }

        const ref = referenceFor(canvas, target);
        // the lattice of the grid that is shown (isometric: triangle corners, ruled: rows only)
        const steps = state.gridEnabled
            ? gridSnapSteps(state.gridStyle, state.gridSize)
            : NO_GRID_STEPS;
        if (steps.x === null && steps.y === null && !ref.xs.length && !ref.ys.length) {
            guides = [];
            return;
        }

        const threshold = state.snapThreshold / Math.max(canvas.getZoom(), 0.01);
        target.setCoords(); // Fabric does it after this event: the box was one pointer step old (BUG-298)
        const rect = target.getBoundingRect();

        const movesLeft = LEFT_HANDLES.includes(corner);
        const movesRight = RIGHT_HANDLES.includes(corner);
        const movesTop = TOP_HANDLES.includes(corner);
        const movesBottom = BOTTOM_HANDLES.includes(corner);

        let sx =
            movesLeft || movesRight
                ? edgeSnap(rect.left, rect.width, movesLeft, ref.xs, steps.x, threshold)
                : null;
        let sy =
            movesTop || movesBottom
                ? edgeSnap(rect.top, rect.height, movesTop, ref.ys, steps.y, threshold)
                : null;

        // Corner handles keep the aspect ratio (Shift flips it): the closer snap drives both axes.
        const uniform =
            CORNER_HANDLES.includes(corner) && canvas.uniformScaling !== hasKey(e.e, 'shiftKey');
        if (uniform) {
            if (sx && sy) {
                if (Math.abs(sx.ratio - 1) <= Math.abs(sy.ratio - 1))
                    sy = { ratio: sx.ratio, snap: NO_SNAP };
                else sx = { ratio: sy.ratio, snap: NO_SNAP };
            } else if (sx) {
                sy = { ratio: sx.ratio, snap: NO_SNAP };
            } else if (sy) {
                sx = { ratio: sy.ratio, snap: NO_SNAP };
            }
        }

        if (!sx && !sy) {
            guides = [];
            return;
        }

        target.set({
            scaleX: sx ? target.scaleX * sx.ratio : target.scaleX,
            scaleY: sy ? target.scaleY * sy.ratio : target.scaleY,
        });
        target.setCoords();

        // Keep the opposite edge pinned where it was.
        const next = target.getBoundingRect();
        let shiftX = 0;
        let shiftY = 0;
        if (sx)
            shiftX = movesLeft
                ? rect.left + rect.width - (next.left + next.width)
                : rect.left - next.left;
        if (sy)
            shiftY = movesTop
                ? rect.top + rect.height - (next.top + next.height)
                : rect.top - next.top;
        if (shiftX !== 0 || shiftY !== 0) {
            target.set({ left: target.left + shiftX, top: target.top + shiftY });
            target.setCoords();
        }

        const final = target.getBoundingRect();
        guides = [
            ...axisGuides(
                'x',
                [movesLeft ? final.left : final.left + final.width],
                final,
                ref.boxes,
                sx?.snap ?? NO_SNAP,
            ),
            ...axisGuides(
                'y',
                [movesTop ? final.top : final.top + final.height],
                final,
                ref.boxes,
                sy?.snap ?? NO_SNAP,
            ),
        ];
    };

    /* ---------------------------- Canvas lifecycle --------------------------- */

    const attach = (canvas: fabric.Canvas) => {
        if (attachedCanvas === canvas) return;
        detachListeners?.();

        canvas.on('object:moving', onMoving);
        canvas.on('object:scaling', onScaling);
        canvas.on('mouse:down', clearGuides);
        canvas.on('mouse:up', clearGuides);
        canvas.on('selection:cleared', clearGuides);
        canvas.on('after:render', onAfterRender);

        runFirst(canvas, 'object:moving', onMoving);
        runFirst(canvas, 'object:scaling', onScaling);

        // Paint the grid between the background and the objects, so shapes sit ON TOP of it.
        // _renderBackground is a Fabric internal; if it's missing we fall back to painting on top.
        const patchable = canvas as unknown as {
            _renderBackground?: (ctx: CanvasRenderingContext2D) => void;
        };
        const originalRenderBackground = patchable._renderBackground;
        gridPaintedInBackground = false;

        if (GRID_BEHIND_OBJECTS && typeof originalRenderBackground === 'function') {
            patchable._renderBackground = function (this: unknown, ctx: CanvasRenderingContext2D) {
                originalRenderBackground.call(this, ctx);
                if (get().gridEnabled && isMainContext(ctx, canvas)) {
                    withScreenSpace(ctx, canvas, () => paintBoardGrid(ctx, canvas));
                }
            };
            gridPaintedInBackground = true;
        }

        if (DEBUG_SNAP)
            console.debug('[snap] attached', { canvas, gridInBackground: gridPaintedInBackground });

        attachedCanvas = canvas;
        detachListeners = () => {
            canvas.off('object:moving', onMoving);
            canvas.off('object:scaling', onScaling);
            canvas.off('mouse:down', clearGuides);
            canvas.off('mouse:up', clearGuides);
            canvas.off('selection:cleared', clearGuides);
            canvas.off('after:render', onAfterRender);
            if (gridPaintedInBackground) delete patchable._renderBackground; // fall back to the prototype method
            gridPaintedInBackground = false;
            attachedCanvas = null;
            guides = [];
            reference = null;
        };

        canvas.requestRenderAll();
    };

    /** Safe to call any time: attaches to the current canvas if we haven't yet. */
    const ensureAttached = () => {
        const canvas = get().canvas;
        if (canvas) attach(canvas);
        return canvas;
    };

    // Re-attach whenever the canvas is created / replaced / disposed (mode switches, page switches...).
    store.subscribe((state, prevState) => {
        if (state.canvas === prevState.canvas) return;
        if (state.canvas) {
            attach(state.canvas);
        } else {
            detachListeners?.();
            detachListeners = null;
        }
    });

    // Grid default per board mode: entering the whiteboard shows the dot grid, entering a design
    // page starts clean. Leaving the editor (mode null) and coming back to the same mode keeps the
    // user's choice.
    let lastMode: 'design' | 'whiteboard' | null = null;
    store.subscribe((state) => {
        const mode = (state as { boardMode?: BoardMode }).boardMode;
        if ((mode !== 'design' && mode !== 'whiteboard') || mode === lastMode) return;
        lastMode = mode;
        get().setGridEnabled(GRID_ON_BY_DEFAULT[mode]);
    });

    // Style and size live in Settings per board mode (saved); the store keys mirror the current mode.
    const syncGridPrefs = () => {
        const s = get();
        const prefs: GridPrefs | undefined = s.settings?.grid?.[gridModeFor(s.boardMode)];
        if (!prefs || (prefs.style === s.gridStyle && prefs.size === s.gridSize)) return;
        set({ gridStyle: prefs.style, gridSize: prefs.size });
        attachedCanvas?.requestRenderAll();
    };
    store.subscribe((state, prevState) => {
        if (state.settings !== prevState.settings || state.boardMode !== prevState.boardMode)
            syncGridPrefs();
    });

    const writeGridPrefs = (patch: Partial<GridPrefs>) => {
        const s = get();
        if (typeof s.setGridPrefs === 'function') s.setGridPrefs(gridModeFor(s.boardMode), patch);
        else set(patch.style ? { gridStyle: patch.style } : { gridSize: patch.size });
        syncGridPrefs();
        ensureAttached()?.requestRenderAll();
    };

    // Covers the case where the canvas already exists when this slice is created.
    queueMicrotask(ensureAttached);

    /* --------------------------------- State --------------------------------- */

    return {
        // off by default, like Figma / Canva: a clean page, objects move freely (top bar turns them on)
        gridEnabled: false,
        gridSize: DEFAULT_GRID_PREFS.design.size,
        gridStyle: DEFAULT_GRID_PREFS.design.style,
        snapEnabled: false,
        snapToObjects: true,
        snapThreshold: DEFAULT_SNAP_THRESHOLD,

        setGridEnabled: (enabled) => {
            if (get().gridEnabled !== enabled) set({ gridEnabled: enabled });
            ensureAttached()?.requestRenderAll();
        },

        toggleGrid: () => get().setGridEnabled(!get().gridEnabled),

        setGridSize: (size) => {
            const next = clampGridSize(size);
            if (next !== null) writeGridPrefs({ size: next });
        },

        setGridStyle: (style) => {
            if (isGridStyle(style)) writeGridPrefs({ style });
        },

        setSnapEnabled: (enabled) => {
            if (get().snapEnabled !== enabled) set({ snapEnabled: enabled });
            ensureAttached();
        },

        toggleSnap: () => get().setSnapEnabled(!get().snapEnabled),

        setSnapToObjects: (enabled) => {
            if (get().snapToObjects !== enabled) set({ snapToObjects: enabled });
        },

        toggleSnapToObjects: () => get().setSnapToObjects(!get().snapToObjects),

        setSnapThreshold: (px) => {
            if (!Number.isFinite(px)) return;
            set({ snapThreshold: clamp(Math.round(px), 1, MAX_SNAP_THRESHOLD) });
        },

        drawGrid: () => {
            ensureAttached()?.requestRenderAll();
        },
    };
};
