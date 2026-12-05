/**
 * Design board window (deep zoom BUG-221, pasteboard BUG-234; decision Q2 amended 2026-11-16 and 2026-12-02).
 * The design canvas stays a page-sized Fabric canvas with an identity viewport (export, thumbnails, templates,
 * snapping and the rulers rely on that). Only its pixel buffer differs: it covers the part of the BOARD that is
 * in view (the "window": page and the grey pasteboard around it, so its origin can be negative) at screen
 * density, drawn under a translated base transform. Sharp at 6400 % and shapes past the page edge are drawn,
 * with a buffer about the size of the view. Pointer events get the window's offset back (`_getPointerImpl`).
 *
 * Anything that maps the canvas to the screen asks `canvasClientRect` (the page's rectangle on screen,
 * whatever the buffer covers) or `baseTransform` (the context's page → device transform).
 */
import { FabricObject, IText, Point, type Canvas } from 'fabric';
import type * as fabric from 'fabric';
import { boardDensity } from './renderRatio';

/** The part of the board the buffer covers, in page px (0, 0 = the page's corner), and its densities. */
export type ZoomWindow = {
    ox: number;
    oy: number;
    ww: number;
    wh: number;
    /** CSS px per page px (fit × zoom). */
    scale: number;
    /** Device px per page px (screen density × scale). */
    ratio: number;
};

type WindowedCanvas = fabric.Canvas & {
    __fbWindow?: ZoomWindow | null;
    __fbPointerPatched?: boolean;
    __fbBoundsPatched?: boolean;
    contextTop?: CanvasRenderingContext2D;
    contextContainer?: CanvasRenderingContext2D;
    _getPointerImpl?: (e: Event, fromViewport?: boolean) => fabric.Point;
};

/** Extra area drawn around the view (CSS px): a fast scroll shows no empty edge, a short one needs no redraw. */
export const WINDOW_MARGIN_CSS = 96;

/** What the board shows: CSS px, except `page` (page px). */
export type BoardView = {
    scroll: { x: number; y: number };
    view: { w: number; h: number };
    /** The artboard's position inside the stage. */
    art: { x: number; y: number };
    /** The scrolled area: the window never passes it (it would make the board scroll further). */
    stage: { w: number; h: number };
    page: { w: number; h: number };
    /** CSS px per page px (fit × zoom). */
    scale: number;
    dpr: number;
    margin?: number;
};

/** The window's density: its largest size (the view plus the margin) stays within the canvas limits. */
const densityOf = (o: BoardView) => {
    const m = 2 * (o.margin ?? WINDOW_MARGIN_CSS);
    return boardDensity(o.dpr, o.view.w + m, o.view.h + m);
};

/** The window for this view: the visible part of the stage plus a margin, on whole device px. */
export function visibleWindow(o: BoardView): ZoomWindow | null {
    const s = o.scale;
    if (!(s > 0) || !(o.page.w > 0) || !(o.page.h > 0) || !(o.view.w > 0) || !(o.view.h > 0))
        return null;
    const m = o.margin ?? WINDOW_MARGIN_CSS;
    const d = densityOf(o);
    const span = (scroll: number, view: number, art: number, stage: number) => {
        const from = Math.max(Math.ceil(-art * d), Math.floor((scroll - art - m) * d));
        const to = Math.min(
            Math.floor((stage - art) * d),
            Math.ceil((scroll + view - art + m) * d),
        );
        return { from, size: to - from };
    };
    const x = span(o.scroll.x, o.view.w, o.art.x, o.stage.w);
    const y = span(o.scroll.y, o.view.h, o.art.y, o.stage.h);
    if (x.size <= 0 || y.size <= 0) return null;
    const ratio = d * s;
    return {
        ox: x.from / ratio,
        oy: y.from / ratio,
        ww: x.size / ratio,
        wh: y.size / ratio,
        scale: s,
        ratio,
    };
}

/** Does the drawn window still cover the view at the same density? Then a scroll needs no redraw. */
export function windowCovers(w: ZoomWindow, o: BoardView): boolean {
    if (w.scale !== o.scale || w.ratio !== densityOf(o) * o.scale) return false;
    const need = visibleWindow({ ...o, margin: 0, dpr: w.ratio / w.scale });
    const slack = 1 / w.ratio;
    return (
        !!need &&
        w.ox <= need.ox + slack &&
        w.oy <= need.oy + slack &&
        w.ox + w.ww >= need.ox + need.ww - slack &&
        w.oy + w.wh >= need.oy + need.wh - slack
    );
}

export const windowOf = (canvas: fabric.Canvas | null | undefined): ZoomWindow | null =>
    (canvas as WindowedCanvas | null | undefined)?.__fbWindow ?? null;

/** The page → device transform of the canvas contexts (what Fabric draws under). */
export function baseTransform(
    canvas: fabric.Canvas,
): [number, number, number, number, number, number] {
    const w = windowOf(canvas);
    const r = canvas.getRetinaScaling();
    return w ? [r, 0, 0, r, -w.ox * r, -w.oy * r] : [r, 0, 0, r, 0, 0];
}

/** Where the whole page is on screen (client px), also while only a window of it is drawn. */
export function canvasClientRect(
    canvas: fabric.Canvas,
): { left: number; top: number; width: number; height: number } | null {
    const upper = (canvas as WindowedCanvas).upperCanvasEl;
    const r = upper?.getBoundingClientRect?.();
    if (!r) return null;
    const w = windowOf(canvas);
    if (!w) return { left: r.left, top: r.top, width: r.width, height: r.height };
    return {
        left: r.left - w.ox * w.scale,
        top: r.top - w.oy * w.scale,
        width: canvas.getWidth() * w.scale,
        height: canvas.getHeight() * w.scale,
    };
}

/**
 * A scene point (canvas coordinates, before the viewport transform) in client px: viewport zoom / pan, then
 * the page as shown (fit scale in design, deep zoom window). Floats and note pins anchor with it.
 */
export function sceneToClient(
    canvas: fabric.Canvas,
    p: { x: number; y: number },
): { x: number; y: number } | null {
    const rect = canvasClientRect(canvas);
    if (!rect) return null;
    const vt = canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0];
    const k = canvas.getWidth() > 0 ? rect.width / canvas.getWidth() : 1;
    return {
        x: rect.left + (vt[0]! * p.x + vt[2]! * p.y + vt[4]!) * k,
        y: rect.top + (vt[1]! * p.x + vt[3]! * p.y + vt[5]!) * k,
    };
}

/** The inverse of `sceneToClient` (dragging a note pin). Null when the canvas is not on screen. */
export function clientToScene(
    canvas: fabric.Canvas,
    c: { x: number; y: number },
): { x: number; y: number } | null {
    const rect = canvasClientRect(canvas);
    const k = rect && canvas.getWidth() > 0 ? rect.width / canvas.getWidth() : 0;
    if (!rect || !(k > 0)) return null;
    const [a, b, cc, d, e, f] = canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0];
    const det = a! * d! - b! * cc!;
    if (!det) return null;
    const px = (c.x - rect.left) / k - e!;
    const py = (c.y - rect.top) / k - f!;
    return { x: (d! * px - cc! * py) / det, y: (a! * py - b! * px) / det };
}

/** Page px per CSS px of the page on screen (1 / fit × zoom on the design board). */
export function canvasPxPerCss(canvas: fabric.Canvas): number {
    const rect = canvasClientRect(canvas);
    const k = rect?.width ? canvas.getWidth() / rect.width : 1;
    return Number.isFinite(k) && k > 0 ? k : 1;
}

function sizeElement(
    el: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D | undefined,
    w: ZoomWindow,
) {
    el.width = Math.max(1, Math.round(w.ww * w.ratio));
    el.height = Math.max(1, Math.round(w.wh * w.ratio));
    el.style.width = `${w.ww * w.scale}px`;
    el.style.height = `${w.wh * w.scale}px`;
    ctx?.setTransform(w.ratio, 0, 0, w.ratio, -w.ox * w.ratio, -w.oy * w.ratio);
}

/** Pointer events: Fabric maps them into the window; add the window's origin back (page coordinates). */
function patchPointer(canvas: WindowedCanvas) {
    if (canvas.__fbPointerPatched || !canvas._getPointerImpl) return;
    canvas.__fbPointerPatched = true;
    const impl = canvas._getPointerImpl.bind(canvas);
    canvas._getPointerImpl = (e, fromViewport) => {
        const p = impl(e, fromViewport);
        const w = canvas.__fbWindow;
        return w ? p.add({ x: w.ox, y: w.oy } as Point) : p;
    };
}

/**
 * Fabric draws the selection handles after `ctx.setTransform(retina, 0, 0, retina, 0, 0)`, which drops the window's
 * offset: while a window is drawn, that reset keeps the offset (one prototype patch, installed on first use).
 */
function patchControls() {
    const proto = FabricObject.prototype as unknown as Record<string, unknown> & {
        drawControls: (this: FabricObject, ctx: CanvasRenderingContext2D, style?: object) => void;
    };
    if (proto.__fbDeepZoomControls) return;
    proto.__fbDeepZoomControls = true;
    const draw = proto.drawControls;
    proto.drawControls = function (
        this: FabricObject,
        ctx: CanvasRenderingContext2D,
        style?: object,
    ) {
        const w = windowOf(this.canvas as Canvas | undefined);
        if (!w) return draw.call(this, ctx, style);
        const native = ctx.setTransform;
        ctx.setTransform = function (this: CanvasRenderingContext2D, ...m: number[]) {
            const [a, b, c, d, e, f] = m;
            return native.call(this, a, b, c, d, e - a * w.ox - c * w.oy, f - b * w.ox - d * w.oy);
        } as typeof ctx.setTransform;
        try {
            return draw.call(this, ctx, style);
        } finally {
            ctx.setTransform = native;
        }
    };
}

/**
 * Fabric clears and culls by the page (0, 0, width, height). On the board's own canvases that is the window, so the
 * pasteboard is cleared too and shapes past the page edge are drawn. An export (retina off, its own context) keeps
 * Fabric's page. Half a window of slack: shadows and blurs reach further than the box Fabric culls by.
 */
function patchBounds(canvas: WindowedCanvas) {
    if (canvas.__fbBoundsPatched || !canvas.clearContext || !canvas.calcViewportBoundaries) return;
    canvas.__fbBoundsPatched = true;
    const clear = canvas.clearContext.bind(canvas);
    canvas.clearContext = (ctx) => {
        const w = canvas.__fbWindow;
        if (!w || (ctx !== canvas.contextTop && ctx !== canvas.contextContainer)) return clear(ctx);
        const px = 1 / w.ratio; // rounding: never leave a line at the window's edge
        ctx.clearRect(w.ox - px, w.oy - px, w.ww + 2 * px, w.wh + 2 * px);
    };
    const bounds = canvas.calcViewportBoundaries.bind(canvas);
    canvas.calcViewportBoundaries = () => {
        const w = canvas.__fbWindow;
        if (!w || !canvas.enableRetinaScaling) return bounds();
        const x0 = w.ox - w.ww / 2;
        const y0 = w.oy - w.wh / 2;
        const x1 = w.ox + w.ww * 1.5;
        const y1 = w.oy + w.wh * 1.5;
        return (canvas.vptCoords = {
            tl: new Point(x0, y0),
            tr: new Point(x1, y0),
            bl: new Point(x0, y1),
            br: new Point(x1, y1),
        });
    };
}

type TextInternals = IText & {
    clearContextTop: (restore?: boolean) => CanvasRenderingContext2D | undefined;
    _calcTextareaPosition: () => Record<string, string>;
};

/**
 * Text editing: Fabric places its hidden textarea, and the cursor of a text inside a clipped group (BUG-227), from
 * retina × viewport only. For those two steps the viewport carries the window's offset (one prototype patch).
 */
function patchText() {
    const proto = IText.prototype as unknown as TextInternals & { __fbDeepZoomText?: boolean };
    if (proto.__fbDeepZoomText) return;
    proto.__fbDeepZoomText = true;
    const shifted = (canvas: fabric.Canvas, w: ZoomWindow): fabric.TMat2D => {
        const [a, b, c, d, e, f] = canvas.viewportTransform;
        return [a, b, c, d, e - w.ox, f - w.oy];
    };
    const place = proto._calcTextareaPosition;
    proto._calcTextareaPosition = function (this: TextInternals) {
        const canvas = this.canvas as fabric.Canvas | undefined;
        const w = windowOf(canvas);
        if (!canvas || !w) return place.call(this);
        const vpt = canvas.viewportTransform;
        canvas.viewportTransform = shifted(canvas, w);
        try {
            return place.call(this);
        } finally {
            canvas.viewportTransform = vpt;
        }
    };
    const draw = proto.renderCursorOrSelection;
    proto.renderCursorOrSelection = function (this: TextInternals) {
        const canvas = this.canvas as fabric.Canvas | undefined;
        const w = windowOf(canvas);
        if (!canvas || !w || !this.isEditing || !this.findAncestorsWithClipPath().length)
            return draw.call(this);
        const vpt = canvas.viewportTransform;
        const clear = this.clearContextTop;
        // the top context already has the offset; only the buffers Fabric makes after this step need it
        this.clearContextTop = (restore) => {
            const ctx = clear.call(this, restore);
            canvas.viewportTransform = shifted(canvas, w);
            return ctx;
        };
        try {
            return draw.call(this);
        } finally {
            canvas.viewportTransform = vpt;
            delete (this as Partial<TextInternals>).clearContextTop;
        }
    };
}

/** Draw `w` of the board. The logical canvas stays page-sized. */
export function applyWindow(canvas: fabric.Canvas, w: ZoomWindow): void {
    const c = canvas as WindowedCanvas;
    patchPointer(c);
    patchControls();
    patchBounds(c);
    patchText();
    c.__fbWindow = w;
    // export / thumbnails turn retina off (`toCanvasElement`): shadows and blur must not use the screen density then
    (c as { getRetinaScaling: () => number }).getRetinaScaling = () =>
        c.enableRetinaScaling ? w.ratio : 1;
    sizeElement(c.lowerCanvasEl, c.contextContainer, w);
    if (c.upperCanvasEl) sizeElement(c.upperCanvasEl, c.contextTop, w);
    const wrapper = c.wrapperEl;
    if (wrapper) {
        Object.assign(wrapper.style, {
            position: 'absolute',
            left: `${w.ox * w.scale}px`,
            top: `${w.oy * w.scale}px`,
            width: `${w.ww * w.scale}px`,
            height: `${w.wh * w.scale}px`,
        });
    }
    // resizing wiped the top canvas: redraw the stroke / selection box in progress
    (c as unknown as { hasLostContext: boolean }).hasLostContext = true;
    c.calcOffset?.();
    c.calcViewportBoundaries?.();
    c.requestRenderAll();
}
