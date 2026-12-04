import * as fabric from 'fabric';
import type { SliceCreator } from '../types';
import { finishFreehand } from '../brushes/finishFreehand';
import { drawingState } from '../pencilStyle';
import { screenScale } from '@/lib/canvas/screenScale';
import {
    BLEND_MODES,
    DEFAULT_BRUSH_STATE,
    buildBrushCursor,
    clamp,
    getPreset,
    isBrushId,
    isStrokeBrush,
    makeTexture,
    mixWithWhite,
    toHex6,
    toRgba,
    usesRgbaColor,
    type BlendMode,
    type LineCap,
    type LineJoin,
    type LineStyle,
} from '../brushConfig';

/*
 * Brush slice for the Fabric (v6+) canvas editor.
 *
 * - Every setter updates the store first, then the canvas (works before mount).
 * - All brush configuration lives in buildBrush(), so nothing can drift.
 * - Strokes are styled in `before:path:created`, so undo/redo snapshots already
 *   contain blend mode, opacity, fill and shadow.
 */

import { VariableWidthBrush, type Pt } from '../brushes/variableWidthBrush';
import { createNibBrush } from '../brushes/nibBrush';
import { StrokeEraserBrush } from '../brushes/strokeEraser';
import { createStampBrush } from '../brushes/stampBrush';
import { addSymmetryCopies } from '../brushes/symmetryCopies';
import { isSymmetryMode } from '@/lib/canvas/symmetry';
import type { NibStyle } from '../nibStyle';
import type { StampParams } from '@/lib/brushes/stamp/stampParams';

type BrushSettings = typeof DEFAULT_BRUSH_STATE;

/** What the brush factory and stroke styling read: brush settings + the store bits around them. */
type DrawState = BrushSettings & {
    canvas?: fabric.Canvas | null;
    activeTool?: unknown;
    pencilStyle?: unknown;
    autoClose?: unknown;
    speedWidth?: boolean;
    nibStyle?: NibStyle;
    stampOverrides?: Record<string, Partial<StampParams>>;
};

/** Raw input to the brush setters; `sanitize` validates every key. */
type BrushPatch = Record<string, unknown>;

export type BrushSlice = BrushSettings & {
    initBrush: () => void;
    refreshBrushCursor: () => void;
    setBrush: (options?: BrushPatch) => void;
    updateBrush: (partial: BrushPatch) => void;
    setBrushWidth: (o?: number | { width?: number }) => void;
    setBrushColor: (o?: string | { color?: string }) => void;
    setSymmetry: (mode: string) => void;
    recenterSymmetry: () => void;
    commitRecentColor: (color: string) => void;
    resetBrush: () => void;
};

const ERASER_PREVIEW = 'rgba(110, 110, 110, 0.45)';
const HOOK_FLAG = '__fbBrushHooks';

type Hookable = fabric.Canvas & { [HOOK_FLAG]?: boolean };

/* ------------------------------------------------------------------ */
/* brush factory                                                       */
/* ------------------------------------------------------------------ */

function buildShadow(s: DrawState) {
    if (!(s.shadowBlur > 0 || s.shadowOffsetX || s.shadowOffsetY)) return null;
    const base = s.shadowMatchColor ? s.color : s.brushShadowColor;
    return new fabric.Shadow({
        color: toRgba(base, s.shadowOpacity),
        blur: s.shadowBlur,
        offsetX: s.shadowOffsetX,
        offsetY: s.shadowOffsetY,
    });
}

function buildBrush(canvas: fabric.Canvas, s: DrawState): fabric.BaseBrush {
    const preset = getPreset(s.brush);
    const engine = preset.engine;
    const eraser = engine === 'eraser';
    let brush: fabric.BaseBrush;

    if (eraser && s.eraserMode === 'stroke') brush = new StrokeEraserBrush(canvas);
    else if (engine === 'nib') brush = createNibBrush(canvas, s);
    else if (engine === 'ink' || engine === 'calligraphy') {
        const vw = new VariableWidthBrush(canvas);
        vw.mode = engine;
        vw.smoothing = s.smoothing;
        vw.taper = s.taper;
        vw.nibAngle = (s.nibAngle * Math.PI) / 180;
        vw.speedWidth = s.speedWidth !== false;
        brush = vw;
    } else if (engine === 'stamp') brush = createStampBrush(canvas, s);
    else if (engine === 'circle') brush = new fabric.CircleBrush(canvas);
    else if (engine === 'spray') brush = new fabric.SprayBrush(canvas);
    else if (engine === 'pattern' || engine === 'texture') {
        const pattern = new fabric.PatternBrush(canvas);
        if (engine === 'texture' && preset.texture)
            pattern.source = makeTexture(preset.texture, s.color);
        brush = pattern;
    } else brush = new fabric.PencilBrush(canvas); // pencil, marker, highlighter, neon, pixel eraser

    brush.width = s.width;

    if (eraser) brush.color = ERASER_PREVIEW;
    else if (engine === 'neon') brush.color = toRgba(mixWithWhite(s.color, 0.7), s.brushOpacity);
    else if (usesRgbaColor(s.brush))
        brush.color = toRgba(s.color, s.brushOpacity); // live preview shows real opacity
    else brush.color = s.color; // textures / spray / dots: opacity is applied on the finished object

    if (brush instanceof fabric.PencilBrush) {
        brush.decimate = 0.4 + s.smoothing * 0.76; // higher = smoother, fewer points
        brush.strokeLineJoin = eraser ? 'round' : s.lineJoin;
        brush.strokeLineCap =
            eraser || s.lineStyle === 'dotted' || s.lineStyle === 'dashdot' ? 'round' : s.lineCap;
        brush.drawStraightLine = !!s.straightLine && !eraser; // Shift also works by default
        brush.straightLineKey = 'shiftKey';
        const w = s.width;
        brush.strokeDashArray = eraser
            ? null
            : s.lineStyle === 'dashed'
              ? [w * 2, w * 1.5]
              : s.lineStyle === 'dotted'
                ? [0.1, w * 2]
                : s.lineStyle === 'dashdot'
                  ? [w * 3, w * 1.5, 0.1, w * 1.5]
                  : null;
    }

    if (brush instanceof fabric.SprayBrush) {
        const kind = preset.spray ?? 'spray';
        if (kind === 'airbrush') {
            brush.density = clamp(Math.round(s.width * 4), 40, 220);
            brush.dotWidth = 1;
            brush.dotWidthVariance = 0;
            brush.randomOpacity = true;
            brush.optimizeOverlapping = false;
        } else if (kind === 'splatter') {
            brush.density = clamp(Math.round(s.width * 0.6), 6, 40);
            brush.dotWidth = Math.max(2, Math.round(s.width / 5));
            brush.dotWidthVariance = Math.max(
                1,
                Math.min(brush.dotWidth - 1, Math.round(brush.dotWidth * 0.9)),
            );
            brush.randomOpacity = false;
        } else {
            brush.density = clamp(Math.round(s.width * 1.5), 12, 90);
            brush.dotWidth = Math.max(1, Math.round(s.width / 14));
            brush.dotWidthVariance = Math.round(brush.dotWidth / 2);
            brush.randomOpacity = true;
        }
    }

    // shadow / glow
    if (eraser) brush.shadow = null;
    else if (engine === 'neon') {
        // neon always glows; a user-defined shadow overrides the default glow
        brush.shadow =
            buildShadow(s) ??
            new fabric.Shadow({
                color: toRgba(s.color, 0.95),
                blur: 12 + s.width * 1.5,
                offsetX: 0,
                offsetY: 0,
            });
    } else brush.shadow = buildShadow(s);

    return brush;
}

/* ------------------------------------------------------------------ */
/* canvas hooks (style every finished stroke, mirror for symmetry)     */
/* ------------------------------------------------------------------ */

function sceneCenter(canvas: fabric.Canvas): Pt {
    const inv = fabric.util.invertTransform(canvas.viewportTransform);
    const p = new fabric.Point(canvas.getWidth() / 2, canvas.getHeight() / 2).transform(inv);
    return { x: p.x, y: p.y };
}

// Runs BEFORE the stroke is added, so undo/redo snapshots already contain these props.
function styleNewPath(path: fabric.FabricObject | undefined, s: DrawState) {
    if (!path) return;
    const engine = getPreset(s.brush).engine;

    if (engine === 'eraser') {
        path.set({
            stroke: '#000',
            opacity: 1,
            globalCompositeOperation: 'destination-out',
            selectable: false,
            evented: false,
        });
        return;
    }

    path.set({ perPixelTargetFind: true, targetFindTolerance: 4, isFreehand: true });
    if (path instanceof fabric.Path && s.canvas)
        finishFreehand(path, s, Math.max(12 / screenScale(s.canvas), s.width * 1.5));
    if (!usesRgbaColor(s.brush)) path.set('opacity', s.brushOpacity); // textures, spray, dots, pattern

    const blend = s.blend && s.blend !== 'source-over' ? s.blend : undefined;
    if (blend) path.set('globalCompositeOperation', blend);

    if (s.fillEnabled && isStrokeBrush(s.brush) && path instanceof fabric.Path) {
        path.set('fill', toRgba(s.fillColor, s.fillOpacity));
    }
}

function ensureHooks(canvas: Hookable, get: () => DrawState) {
    if (canvas[HOOK_FLAG]) return;
    canvas[HOOK_FLAG] = true; // a re-created canvas is a new object, so it gets hooked again
    canvas.on('before:path:created', (opt) => styleNewPath(opt?.path, drawingState(get())));
    canvas.on('path:created', (opt) => {
        const st = drawingState(get());
        if (getPreset(st.brush).engine === 'eraser') return;
        addSymmetryCopies(canvas, opt?.path, st, sceneCenter(canvas)).catch((e) =>
            console.error('[brush] symmetry copies failed', e),
        );
    });
}

/* ------------------------------------------------------------------ */
/* input sanitising                                                    */
/* ------------------------------------------------------------------ */

const num = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
    (list as readonly unknown[]).includes(v);

function sanitize(p: BrushPatch): Partial<BrushSettings> {
    const o: Partial<BrushSettings> = {};
    if (p.brush !== undefined && isBrushId(p.brush)) o.brush = p.brush;
    if (p.color !== undefined) o.color = toHex6(p.color as string);
    if (p.width !== undefined) o.width = clamp(Math.round(num(p.width, 1)), 1, 200);
    if (p.brushOpacity !== undefined) o.brushOpacity = clamp(num(p.brushOpacity, 1), 0.05, 1);
    if (p.smoothing !== undefined) o.smoothing = clamp(num(p.smoothing, 0), 0, 10);
    if (p.taper !== undefined) o.taper = clamp(num(p.taper, 0), 0, 10);
    if (p.nibAngle !== undefined) o.nibAngle = clamp(num(p.nibAngle, 45), 0, 180);
    if (oneOf<LineCap>(['round', 'butt', 'square'], p.lineCap)) o.lineCap = p.lineCap;
    if (oneOf<LineJoin>(['round', 'bevel', 'miter'], p.lineJoin)) o.lineJoin = p.lineJoin;
    if (oneOf<LineStyle>(['solid', 'dashed', 'dotted', 'dashdot'], p.lineStyle))
        o.lineStyle = p.lineStyle;
    if (BLEND_MODES.some((b) => b.value === p.blend)) o.blend = p.blend as BlendMode;

    if (p.shadowBlur !== undefined) o.shadowBlur = clamp(Math.round(num(p.shadowBlur, 0)), 0, 60);
    if (p.shadowOffsetX !== undefined)
        o.shadowOffsetX = clamp(Math.round(num(p.shadowOffsetX, 0)), -60, 60);
    if (p.shadowOffsetY !== undefined)
        o.shadowOffsetY = clamp(Math.round(num(p.shadowOffsetY, 0)), -60, 60);
    if (p.brushShadowColor !== undefined) o.brushShadowColor = toHex6(p.brushShadowColor as string);
    if (p.shadowOpacity !== undefined) o.shadowOpacity = clamp(num(p.shadowOpacity, 1), 0.05, 1);
    if (p.shadowMatchColor !== undefined) o.shadowMatchColor = !!p.shadowMatchColor;

    if (p.fillEnabled !== undefined) o.fillEnabled = !!p.fillEnabled;
    if (p.fillColor !== undefined) o.fillColor = toHex6(p.fillColor as string);
    if (p.fillOpacity !== undefined) o.fillOpacity = clamp(num(p.fillOpacity, 1), 0.05, 1);

    if (oneOf(['pixel', 'stroke'] as const, p.eraserMode)) o.eraserMode = p.eraserMode;
    if (isSymmetryMode(p.symmetry)) o.symmetry = p.symmetry;
    if (p.symmetryCenter !== undefined)
        o.symmetryCenter = p.symmetryCenter as BrushSettings['symmetryCenter'];
    if (p.symmetryAngle !== undefined) o.symmetryAngle = clamp(num(p.symmetryAngle, 90), 0, 180);
    if (p.symmetryCount !== undefined)
        o.symmetryCount = clamp(Math.round(num(p.symmetryCount, 6)), 2, 64);
    if (p.straightLine !== undefined) o.straightLine = !!p.straightLine;
    return o;
}

/* ------------------------------------------------------------------ */
/* slice                                                               */
/* ------------------------------------------------------------------ */

export const createBrushSlice: SliceCreator<BrushSlice> = (set, get) => {
    const apply = () => {
        const s = get();
        const canvas = s.canvas;
        if (!canvas) return;
        ensureHooks(canvas, get);
        canvas.freeDrawingBrush = buildBrush(canvas, drawingState(s));
        canvas.freeDrawingCursor = s.cursor;
        canvas.requestRenderAll();
    };

    // single entry point: merge -> store -> canvas
    const patch = (partial: BrushPatch, label = 'canvas/brush') => {
        const s = get();
        const next: Partial<BrushSettings> = sanitize(partial ?? {});
        const merged = { ...s, ...next };
        next.cursor =
            (partial?.cursor as string | undefined) ??
            buildBrushCursor(
                drawingState(merged).width * (s.canvas?.getZoom?.() ?? 1),
                drawingState(merged).brush === 'eraser',
            );
        set(next, false, label);
        apply();
    };

    const presetDefaults = (type: string) => {
        const p = getPreset(type);
        return {
            width: p.width,
            brushOpacity: p.opacity,
            lineCap: p.lineCap,
            smoothing: p.smoothing,
            blend: p.blend ?? 'source-over',
        };
    };

    return {
        ...DEFAULT_BRUSH_STATE,

        /** Re-apply the current settings to the canvas (call on mount / after zoom). */
        initBrush: () => patch({}, 'canvas/brush-init'),
        refreshBrushCursor: () => patch({}, 'canvas/brush-cursor'),

        /** Backwards compatible: setBrush({ brush, color, width, ... }) */
        setBrush: (options = {}) => {
            const s = get();
            const type = options.brush;
            const switching = isBrushId(type) && type !== s.brush;
            if (switching) patch({ ...presetDefaults(type), ...options }, 'canvas/brush-type');
            else patch(options);
        },

        /** Generic updater: updateBrush({ brushOpacity: 0.5, lineStyle: 'dashed', shadowBlur: 10 }) */
        updateBrush: (partial) => patch(partial),

        setBrushWidth: (o = {}) =>
            patch({ width: typeof o === 'number' ? o : (o?.width ?? get().width) }),
        setBrushColor: (o = {}) =>
            patch({ color: typeof o === 'string' ? o : (o?.color ?? get().color) }),

        setSymmetry: (mode) => {
            const s = get();
            const center =
                mode === 'none'
                    ? null
                    : (s.symmetryCenter ?? (s.canvas ? sceneCenter(s.canvas) : null));
            patch({ symmetry: mode, symmetryCenter: center });
        },
        /** Move the mirror axis to the middle of what the user is currently looking at. */
        recenterSymmetry: () => {
            const canvas = get().canvas;
            if (canvas) patch({ symmetryCenter: sceneCenter(canvas) });
        },

        commitRecentColor: (color) => {
            const hex = toHex6(color);
            const list = [hex, ...(get().recentColors as string[]).filter((c) => c !== hex)].slice(
                0,
                8,
            );
            set({ recentColors: list }, false, 'canvas/brush-recent');
        },

        resetBrush: () => {
            patch({
                ...presetDefaults(get().brush),
                lineJoin: 'round',
                lineStyle: 'solid',
                taper: 4,
                nibAngle: 45,
                shadowBlur: 0,
                shadowOffsetX: 0,
                shadowOffsetY: 0,
                shadowMatchColor: true,
                shadowOpacity: 0.6,
                fillEnabled: false,
                straightLine: false,
            });
        },
    };
};
