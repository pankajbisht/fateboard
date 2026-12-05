import * as fabric from 'fabric';
import type { SliceCreator } from '../types';
import { canvasClientRect, sceneToClient } from '@/lib/canvas/deepZoom';
import { fitGap, openZoom, pageFitScale } from '@/lib/canvas/pageFit';
import { normalizePageSetup } from '@/lib/document/pageSetup';
import { pageFrameExtent } from '@/lib/document/printMarks';
import { PAGE_SIZES } from '@lib/const/editor';
import type { Orientation, PageFormat } from '@lib/types/page';

/**
 * NOTE: add 'Custom' to your PageFormat union in lib/types/page.ts:
 *   export type PageFormat = 'Freehand' | 'Custom' | 'A4' | ...;
 */

export type CustomPageSize = { w: number; h: number };

/** 2 % … 6400 % (BUG-221: was 10 % … 400 %, too little for small objects). Design deep zoom draws only
 * the visible part of the page (lib/canvas/deepZoom), so every level stays sharp. */
export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 64;
export const ZOOM_STEP = 1.25;
export const MIN_PAGE_PX = 50;
export const MAX_PAGE_PX = 10000;

export const DEFAULT_PAGE_BACKGROUND = '#ffffff';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const isFreehand = (format: PageFormat | string) =>
    String(format || '').toLowerCase() === 'freehand';
const isCustom = (format: PageFormat | string) => String(format || '').toLowerCase() === 'custom';

/**
 * Resolve a format + orientation into real page pixels.
 * Works whether PAGE_SIZES stores portrait or landscape, and ignores key casing.
 */
export const resolvePageSize = (
    format: PageFormat,
    orientation: Orientation,
    custom: CustomPageSize | null,
): CustomPageSize | null => {
    let base: CustomPageSize | null;

    if (isCustom(format)) {
        base = custom;
    } else {
        const sizes = PAGE_SIZES as unknown as Record<string, { w: number; h: number }>;
        const key = Object.keys(sizes).find(
            (k) => k.toLowerCase() === String(format || '').toLowerCase(),
        );
        base = key ? sizes[key] : null;
    }

    if (!base) return null;
    const short = Math.min(base.w, base.h);
    const long = Math.max(base.w, base.h);
    return orientation === 'portrait' ? { w: short, h: long } : { w: long, h: short };
};

export interface PageSlice {
    pageFormat: PageFormat;
    orientation: Orientation;
    customSize: CustomPageSize | null;
    pageBackground: string;

    /** User zoom multiplier. 1 = "fit to screen" in paper mode, real 100% in freehand. */
    zoom: number;
    /** Fit scale (page px -> screen px at zoom 1). Always 1 in freehand. */
    scale: number;
    /** Logical page size in page pixels. */
    pageWidth: number;
    pageHeight: number;

    setPageFormat: (format: PageFormat, orientation?: Orientation) => void;
    setOrientation: (orientation: Orientation) => void;
    setCustomPageSize: (w: number, h: number) => void;
    setPageBackground: (color: string) => void;
    /**
     * Which board is mounted. 'design' = CanvasBoard owns the geometry (page drawn at
     * fitScale × zoom, ADR Q2): zoom actions only change state. 'whiteboard' / null = viewport zoom.
     */
    boardMode: 'design' | 'whiteboard' | null;
    setBoardMode: (mode: 'design' | 'whiteboard' | null) => void;
    /** The saved board was read once since the app loaded: `selectedPreset` is the real page size (BUG-291). */
    pageOpened: boolean;
    markPageOpened: () => void;
    setZoom: (zoom: number, point?: { x: number; y: number }) => void;
    zoomIn: () => void;
    zoomOut: () => void;
    /** Touch: move the view by (dx, dy) screen px. Design scrolls the board; whiteboard pans the viewport. */
    panBy: (dx: number, dy: number) => void;
    /** Touch pinch: multiply the zoom by `factor` keeping the point under the fingers (client px) still. */
    pinchZoom: (factor: number, clientX: number, clientY: number) => void;
    fitToScreen: () => void;
    /** Design: the page width (+ bleed / slug / crop-mark frames) fills the board width. Whiteboard: fitToScreen. */
    fitToWidth: () => void;
    /** Whiteboard: zoom / pan so `rect` (scene px) fills the view. Design: no-op (CanvasBoard fits the page). */
    zoomToRect: (
        rect: { left: number; top: number; width: number; height: number },
        padding?: number,
    ) => void;
    applyPageSize: (format?: PageFormat, orientation?: Orientation) => void;
    /** Bring a scene point to the middle of the view, keeping the zoom (through `panBy`). Note pins. */
    centerViewOn: (p: { x: number; y: number }) => void;
}

type GeometryPeers = {
    settings?: { freehand?: boolean };
    selectedPreset?: { width: number; height: number } | null;
    cw?: number;
    ch?: number;
};

/**
 * Design board = CanvasBoard owns the canvas size + viewport (decision Q2, BUG-007). Before the
 * board reports its mode (init), Settings > Freehand decides (Q3: off = design).
 */
const isDesignBoard = (s: { boardMode?: 'design' | 'whiteboard' | null } & GeometryPeers) =>
    s.boardMode ? s.boardMode === 'design' : !s.settings?.freehand;

/** The element the design board scrolls (CanvasBoard marks it `data-board-scroll`). */
const boardScroller = (canvas: fabric.Canvas) =>
    canvas.wrapperEl?.closest?.('[data-board-scroll]') as HTMLElement | null | undefined;

/** Page px shown past every page edge (bleed / slug frames, crop marks): the fits leave room for it. */
const frameExtentOf = (s: { pageSetup?: unknown }) => {
    const setup = normalizePageSetup(s.pageSetup);
    return pageFrameExtent(setup, { frames: setup.guides, marks: setup.cropMarks });
};

/** Canvas px per CSS px of the element plus its page position (the design page is shown scaled). */
const canvasFrame = (canvas: fabric.Canvas) => {
    const rect = canvasClientRect(canvas); // the page on screen, also in deep zoom (BUG-221)
    const k = rect?.width ? canvas.getWidth() / rect.width : 1;
    return { left: rect?.left ?? 0, top: rect?.top ?? 0, k: Number.isFinite(k) && k > 0 ? k : 1 };
};

const nextFrame = (fn: () => void) =>
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : fn();

/**
 * Design: scroll the board (pasteboard and all) to the page, after CanvasBoard drew the new zoom: its middle, or the
 * top first when it is taller than the board (with its frames and the fit gap). `x`: sideways only.
 */
const showPage = (canvas: fabric.Canvas, extent: number, axis: 'x' | 'both' = 'both') =>
    nextFrame(() => {
        const el = boardScroller(canvas);
        const page = canvasClientRect(canvas);
        if (!el || !page || !(page.width > 0)) return;
        const board = el.getBoundingClientRect();
        const gap =
            fitGap({ w: el.clientWidth, h: el.clientHeight }) +
            (extent * page.width) / canvas.getWidth();
        const dx = page.left + page.width / 2 - (board.left + el.clientWidth / 2);
        const tall = page.height + 2 * gap > el.clientHeight + 1;
        const dy = tall
            ? page.top - gap - board.top
            : page.top + page.height / 2 - (board.top + el.clientHeight / 2);
        // under 1 px is rounding (clientHeight is whole px): scrolling it can jump a whole px (BUG-317)
        const by = (d: number) => (Math.abs(d) < 1 ? 0 : d);
        const [x, y] = [by(dx), axis === 'x' ? 0 : by(dy)];
        if (x || y) el.scrollBy(x, y);
    });

export const createPageSlice: SliceCreator<PageSlice> = (set, get) => ({
    pageFormat: 'Freehand',
    orientation: 'landscape',
    customSize: null,
    pageBackground: DEFAULT_PAGE_BACKGROUND,
    zoom: 1,
    scale: 1,
    boardMode: null,
    setBoardMode: (boardMode) => set({ boardMode }, false, 'page/boardMode'),
    pageOpened: false,
    markPageOpened: () => set({ pageOpened: true }, false, 'page/opened'),
    pageWidth: 0,
    pageHeight: 0,

    // FIX: orientation default now keeps the current orientation (the old 'portrait'
    // default made the parameter's meaning depend on call site), and the action
    // name no longer says 'page/orientation' for a format change.
    setPageFormat: (format, orientation = get().orientation) => {
        set({ pageFormat: format, orientation }, false, 'page/setFormat');
        get().applyPageSize(format, orientation);
    },

    setOrientation: (orientation) => {
        if (isFreehand(get().pageFormat)) return; // nothing to rotate in freehand
        set({ orientation }, false, 'page/setOrientation');
        get().applyPageSize(get().pageFormat, orientation);
    },

    setCustomPageSize: (w, h) => {
        const width = Math.round(clamp(Number(w) || 0, MIN_PAGE_PX, MAX_PAGE_PX));
        const height = Math.round(clamp(Number(h) || 0, MIN_PAGE_PX, MAX_PAGE_PX));
        const orientation: Orientation = width > height ? 'landscape' : 'portrait';
        set(
            {
                customSize: { w: width, h: height },
                pageFormat: 'Custom' as PageFormat,
                orientation,
            },
            false,
            'page/setCustomSize',
        );
        get().applyPageSize('Custom' as PageFormat, orientation);
    },

    setPageBackground: (color) => {
        const canvas = get().canvas;
        set({ pageBackground: color }, false, 'page/setBackground');
        if (!canvas) return;
        canvas.backgroundColor = color;
        canvas.requestRenderAll();
    },

    // FIX: zoom used to only call canvas.setZoom() on a fixed-size element, so the page
    // got clipped instead of growing, and `zoom` state desynced from `scale` after
    // every applyPageSize. Now: paper mode resizes the element to pageSize * scale * zoom,
    // freehand zooms around a point (default: viewport centre).
    // ONE zoom path (BUG-007 / BUG-025). Design: CanvasBoard draws the page at fitScale × zoom and
    // scrolls, so only the state changes. Whiteboard: the viewport zooms around `point` (canvas px,
    // default: view centre) and `zoom` always equals the viewport zoom.
    setZoom: (next, point) => {
        const canvas = get().canvas;
        if (!canvas) return;
        const zoom = clamp(next, MIN_ZOOM, MAX_ZOOM);

        if (isDesignBoard(get() as never)) {
            set({ zoom }, false, 'page/setZoom');
            return;
        }

        const p = point
            ? new fabric.Point(point.x, point.y)
            : new fabric.Point(canvas.getWidth() / 2, canvas.getHeight() / 2);
        canvas.zoomToPoint(p, zoom);
        set({ zoom }, false, 'page/setZoom');
        canvas.requestRenderAll();
    },

    zoomIn: () => get().setZoom(get().zoom * ZOOM_STEP),
    zoomOut: () => get().setZoom(get().zoom / ZOOM_STEP),

    panBy: (dx, dy) => {
        const canvas = get().canvas;
        if (!canvas || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
        if (isDesignBoard(get() as never)) {
            boardScroller(canvas)?.scrollBy(-dx, -dy);
            return;
        }
        const { k } = canvasFrame(canvas);
        canvas.relativePan(new fabric.Point(dx * k, dy * k));
        canvas.requestRenderAll();
    },

    pinchZoom: (factor, clientX, clientY) => {
        const canvas = get().canvas;
        if (!canvas || !(factor > 0) || !Number.isFinite(factor)) return;
        if (!isDesignBoard(get() as never)) {
            const { left, top, k } = canvasFrame(canvas);
            get().setZoom(canvas.getZoom() * factor, {
                x: (clientX - left) * k,
                y: (clientY - top) * k,
            });
            return;
        }
        // Design: CanvasBoard re-centres the scroll on every zoom change (it owns the geometry).
        // After that render, scroll on by the focal point's offset from the centre × (k - 1).
        const before = get().zoom;
        get().setZoom(before * factor);
        const k = get().zoom / before;
        const scroller = boardScroller(canvas);
        if (!scroller || k === 1) return;
        const r = scroller.getBoundingClientRect();
        const fx = clientX - (r.left + r.width / 2);
        const fy = clientY - (r.top + r.height / 2);
        nextFrame(() => scroller.scrollBy(fx * (k - 1), fy * (k - 1)));
    },
    zoomToRect: (rect, padding = 40) => {
        const canvas = get().canvas;
        if (!canvas || isDesignBoard(get() as never)) return;
        if (!(rect.width > 0 && rect.height > 0)) return;
        const viewW = canvas.getWidth();
        const viewH = canvas.getHeight();
        const zoom = clamp(
            Math.min(
                Math.max(viewW - padding * 2, 1) / rect.width,
                Math.max(viewH - padding * 2, 1) / rect.height,
            ),
            MIN_ZOOM,
            MAX_ZOOM,
        );
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        canvas.setViewportTransform([
            zoom,
            0,
            0,
            zoom,
            viewW / 2 - cx * zoom,
            viewH / 2 - cy * zoom,
        ]);
        set({ zoom }, false, 'page/zoomToRect');
        canvas.requestRenderAll();
    },

    centerViewOn: (p) => {
        const canvas = get().canvas;
        if (!canvas || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
        const at = sceneToClient(canvas, p);
        const design = isDesignBoard(get() as never);
        const view = design
            ? boardScroller(canvas)?.getBoundingClientRect()
            : canvasClientRect(canvas);
        if (!at || !view) return;
        get().panBy(view.left + view.width / 2 - at.x, view.top + view.height / 2 - at.y);
    },

    fitToScreen: () => {
        if (isDesignBoard(get() as never)) {
            set({ zoom: 1 }, false, 'page/fit');
            const canvas = get().canvas;
            if (canvas) showPage(canvas, frameExtentOf(get() as { pageSetup?: unknown }));
            return;
        }
        get().applyPageSize();
    },

    // zoom = fit width / fit page: the board draws page × fit page × zoom (same formula, lib/canvas/pageFit)
    fitToWidth: () => {
        const s = get();
        const el = s.canvas && boardScroller(s.canvas);
        if (!el || !isDesignBoard(s as never) || !s.pageWidth || !s.pageHeight)
            return get().fitToScreen();
        const extent = frameExtentOf(s as { pageSetup?: unknown });
        const view = { w: el.clientWidth, h: el.clientHeight };
        const page = { w: s.pageWidth, h: s.pageHeight };
        const fit = pageFitScale(view, page, extent, 'page');
        get().setZoom(pageFitScale(view, page, extent, 'width') / fit);
        showPage(s.canvas!, extent, 'x');
    },

    // Design: CanvasBoard owns the canvas size and viewport (Q2, BUG-007); this only resets the
    // zoom and mirrors the page size (one source: `selectedPreset`). Whiteboard: back to 1:1.
    applyPageSize: () => {
        const canvas = get().canvas;
        if (!canvas) return;
        const peers = get() as unknown as GeometryPeers;

        if (isDesignBoard(get() as never)) {
            const preset = peers.selectedPreset;
            // a portrait page opens a bit taller than the board, top first (owner 2026-11-17, lib/canvas/pageFit)
            const el = boardScroller(canvas);
            const view = el ? { w: el.clientWidth, h: el.clientHeight } : { w: 0, h: 0 };
            const page = preset ? { w: preset.width, h: preset.height } : { w: 0, h: 0 };
            const extent = frameExtentOf(get() as { pageSetup?: unknown });
            const zoom = openZoom(view, page, extent);
            set(
                {
                    zoom,
                    ...(preset ? { pageWidth: preset.width, pageHeight: preset.height } : {}),
                },
                false,
                'page/applySize',
            );
            showPage(canvas, extent);
            return;
        }

        const width = peers.cw || canvas.getWidth();
        const height = peers.ch || canvas.getHeight();
        canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
        canvas.calcOffset();
        set({ scale: 1, zoom: 1, pageWidth: width, pageHeight: height }, false, 'page/applySize');
        get().drawBackground?.();
        canvas.requestRenderAll();
    },
});
