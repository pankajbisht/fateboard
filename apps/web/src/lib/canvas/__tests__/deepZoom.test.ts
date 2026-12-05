import { describe, expect, it, vi } from 'vitest';
import * as fabric from 'fabric';
import {
    applyWindow,
    baseTransform,
    canvasClientRect,
    canvasPxPerCss,
    clientToScene,
    sceneToClient,
    visibleWindow,
    windowCovers,
    windowOf,
    type BoardView,
} from '../deepZoom';
import { cacheTooBig, installCrispCache } from '../crispCache';
import { MAX_BACKSTORE_AREA } from '../renderRatio';

/** A page-sized canvas double with the DOM bits deepZoom touches. */
function fakeCanvas(pageW = 1000, pageH = 800) {
    const el = () => {
        const c = document.createElement('canvas');
        return c;
    };
    const lower = el();
    const upper = el();
    const wrapper = document.createElement('div');
    const ctx = () => ({ setTransform: vi.fn() }) as unknown as CanvasRenderingContext2D;
    const canvas = {
        lowerCanvasEl: lower,
        upperCanvasEl: upper,
        wrapperEl: wrapper,
        contextContainer: ctx(),
        contextTop: ctx(),
        getWidth: () => pageW,
        getHeight: () => pageH,
        getRetinaScaling: () => 2,
        enableRetinaScaling: true,
        viewportTransform: [1, 0, 0, 1, 0, 0],
        getZoom: () => 1,
        calcOffset: vi.fn(),
        requestRenderAll: vi.fn(),
        _getPointerImpl: () => new fabric.Point(10, 20),
    };
    return canvas as unknown as fabric.Canvas & typeof canvas;
}

/** A 1000 × 800 page at 1000 %, 100 CSS px from the stage's corner. */
const board = (o: Partial<BoardView> = {}): BoardView => ({
    scroll: { x: 5000, y: 3000 },
    view: { w: 800, h: 600 },
    art: { x: 100, y: 100 },
    stage: { w: 10200, h: 8200 },
    page: { w: 1000, h: 800 },
    scale: 10,
    dpr: 2,
    ...o,
});

describe('board window', () => {
    it('covers the part of the board in view (plus a margin)', () => {
        expect(visibleWindow(board({ margin: 0 }))).toEqual({
            ox: 490,
            oy: 290,
            ww: 80,
            wh: 60,
            scale: 10,
            ratio: 20,
        });
        expect(visibleWindow(board({ page: { w: 0, h: 10 } }))).toBeNull();
        expect(visibleWindow(board({ view: { w: 0, h: 0 } }))).toBeNull(); // not measured yet
    });

    it('on an iPhone or iPad, a window never passes the area Safari can draw (BUG-238)', () => {
        // iPadOS Safari on a 1440p external display (Stage Manager): 2560 × 1440 CSS px at 2x
        const view = { view: { w: 2560, h: 1440 }, scroll: { x: 2000, y: 2000 } };
        const area = (w: { ww: number; wh: number; ratio: number }) =>
            Math.ceil(w.ww * w.ratio) * Math.ceil(w.wh * w.ratio);
        vi.stubGlobal('navigator', {
            userAgent: 'Macintosh',
            platform: 'MacIntel',
            maxTouchPoints: 5,
        });
        try {
            const w = visibleWindow(board(view))!;
            expect(area(w)).toBeLessThanOrEqual(MAX_BACKSTORE_AREA);
            expect(windowCovers(w, board(view))).toBe(true);
        } finally {
            vi.unstubAllGlobals();
        }
        // a desktop browser has no such limit: full density
        expect(visibleWindow(board(view))!.ratio).toBe(20);
    });

    it('reaches past the page into the pasteboard, never past the stage (BUG-234)', () => {
        const w = visibleWindow(board({ scroll: { x: 0, y: 0 } }))!;
        expect([w.ox, w.oy]).toEqual([-10, -10]); // the stage starts 100 CSS px before the page
        const end = visibleWindow(board({ scroll: { x: 9400, y: 7600 } }))!;
        expect(end.ox + end.ww).toBeCloseTo(1010);
        expect(end.oy + end.wh).toBeCloseTo(810);
    });

    it('a short scroll stays inside the drawn window; a long one or a zoom does not', () => {
        const w = visibleWindow(board())!;
        expect(windowCovers(w, board())).toBe(true);
        expect(windowCovers(w, board({ scroll: { x: 5090, y: 3000 } }))).toBe(true);
        expect(windowCovers(w, board({ scroll: { x: 5110, y: 3000 } }))).toBe(false);
        expect(windowCovers(w, board({ scale: 11 }))).toBe(false);
        expect(windowCovers(w, board({ dpr: 1 }))).toBe(false); // moved to another screen
    });

    it('sizes the buffer to the window, translates the contexts and offsets pointer events', () => {
        const c = fakeCanvas();
        const win = { ox: 490, oy: 290, ww: 80, wh: 60, scale: 10, ratio: 20 };
        applyWindow(c, win);
        expect(windowOf(c)).toEqual(win);
        expect(c.lowerCanvasEl.width).toBe(1600); // 80 page px × 20 device px
        expect(c.lowerCanvasEl.style.width).toBe('800px');
        expect(c.contextContainer.setTransform).toHaveBeenCalledWith(20, 0, 0, 20, -9800, -5800);
        expect(c.wrapperEl.style.left).toBe('4900px');
        expect(c.getRetinaScaling()).toBe(20);
        expect(baseTransform(c)).toEqual([20, 0, 0, 20, -9800, -5800]);
        // Fabric maps a pointer into the window; the patch adds the window origin back
        const p = (c as unknown as { _getPointerImpl: () => fabric.Point })._getPointerImpl();
        expect({ x: p.x, y: p.y }).toEqual({ x: 500, y: 310 });
    });

    it('reports the whole page rectangle on screen, also while a window is drawn', () => {
        const c = fakeCanvas();
        c.upperCanvasEl.getBoundingClientRect = () =>
            ({ left: 300, top: 200, width: 800, height: 600 }) as DOMRect;
        applyWindow(c, { ox: 490, oy: 290, ww: 80, wh: 60, scale: 10, ratio: 20 });
        expect(canvasClientRect(c)).toEqual({
            left: -4600,
            top: -2700,
            width: 10000,
            height: 8000,
        });
        expect(canvasPxPerCss(c)).toBeCloseTo(0.1);
        const plain = fakeCanvas(); // the whiteboard: no window
        plain.upperCanvasEl.getBoundingClientRect = c.upperCanvasEl.getBoundingClientRect;
        expect(canvasClientRect(plain)).toEqual({ left: 300, top: 200, width: 800, height: 600 });
    });
});

describe('deep zoom: exports and selection handles (reviewer P1s)', () => {
    it('reports retina 1 while Fabric renders an export (no screen-sized shadows)', () => {
        const c = fakeCanvas();
        applyWindow(c, { ox: 10, oy: 20, ww: 80, wh: 60, scale: 10, ratio: 20 });
        expect(c.getRetinaScaling()).toBe(20);
        c.enableRetinaScaling = false; // what toCanvasElement does
        expect(c.getRetinaScaling()).toBe(1);
    });

    it('selection handles keep the window offset when Fabric resets the transform', () => {
        const c = fakeCanvas();
        applyWindow(c, { ox: 10, oy: 20, ww: 80, wh: 60, scale: 10, ratio: 20 });
        const rect = new fabric.Rect({ width: 10, height: 10 });
        (rect as unknown as { canvas: unknown }).canvas = c;
        rect.setCoords();
        const calls: number[][] = [];
        const ctx = new Proxy({} as Record<string, unknown>, {
            get: (t, k) =>
                k in t
                    ? t[k as string]
                    : k === 'setTransform'
                      ? (...m: number[]) => calls.push(m)
                      : () => undefined,
            set: (t, k, v) => ((t[k as string] = v), true),
        }) as unknown as CanvasRenderingContext2D;
        rect.drawControls(ctx);
        expect(calls[0]).toEqual([20, 0, 0, 20, -200, -400]); // retina reset + the window's translation
        (rect as unknown as { canvas: unknown }).canvas = fakeCanvas(); // no window: Fabric's own reset
        calls.length = 0;
        rect.drawControls(ctx);
        expect(calls[0]?.slice(4)).toEqual([0, 0]);
    });
});

describe('pasteboard: what Fabric clears and culls (BUG-234)', () => {
    const withBounds = () => {
        const c = fakeCanvas();
        const stock = { clear: vi.fn(), bounds: vi.fn(() => 'page') };
        Object.assign(c, { clearContext: stock.clear, calcViewportBoundaries: stock.bounds });
        applyWindow(c, { ox: -50, oy: -20, ww: 200, wh: 100, scale: 1, ratio: 1 });
        return { c, stock };
    };

    it('clears the whole window on its own canvases, and only the page on any other', () => {
        const { c, stock } = withBounds();
        const clearRect = vi.fn();
        (c.contextTop as unknown as { clearRect: unknown }).clearRect = clearRect;
        c.clearContext(c.contextTop);
        expect(clearRect).toHaveBeenCalledWith(-51, -21, 202, 102);
        const other = {} as CanvasRenderingContext2D;
        c.clearContext(other); // an export or Fabric's pixel test
        expect(stock.clear).toHaveBeenCalledWith(other);
    });

    it('a shape past the page edge is on screen; an export culls by the page', () => {
        const { c } = withBounds();
        const { tl, br } = c.calcViewportBoundaries();
        expect(tl.x).toBeLessThanOrEqual(-50);
        expect(br.x).toBeGreaterThanOrEqual(150);
        c.enableRetinaScaling = false; // what toCanvasElement does
        expect(c.calcViewportBoundaries()).toBe('page');
    });
});

describe('text editing in a window', () => {
    const text = (c: ReturnType<typeof fakeCanvas>) => {
        const t = new fabric.IText('abc', { left: 0, top: 0, originX: 'left', originY: 'top' });
        (t as unknown as { canvas: unknown }).canvas = c;
        return t;
    };

    it('the cursor of a text in a clipped group gets the window offset (BUG-227)', () => {
        const c = fakeCanvas();
        applyWindow(c, { ox: 10, oy: 20, ww: 80, wh: 60, scale: 1, ratio: 2 });
        const t = text(c);
        t.isEditing = true;
        t.clipPath = new fabric.Rect({ width: 5, height: 5 });
        let seen: number[] = [];
        const top = {
            canvas: document.createElement('canvas'),
            get restore() {
                return () => undefined;
            },
        };
        vi.spyOn(t, 'clearContextTop').mockImplementation(() => top as never);
        const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
            () =>
                new Proxy({} as Record<string, unknown>, {
                    get:
                        (_, k) =>
                        (...m: number[]) => {
                            if (k === 'transform' && !seen.length) seen = m;
                        },
                    set: () => true,
                }) as never,
        );
        try {
            t.renderCursorOrSelection();
        } catch {
            // the stub contexts end the drawing early; only the first transform matters
        }
        spy.mockRestore();
        expect(seen).toEqual([1, 0, 0, 1, -10, -20]); // the viewport, shifted by the window
        expect(c.viewportTransform).toEqual([1, 0, 0, 1, 0, 0]); // and put back
    });
});

describe('crisp cache', () => {
    it('knows when Fabric would cap (and stretch) a cache', () => {
        expect(cacheTooBig(1000, 1000)).toBe(false);
        expect(cacheTooBig(5000, 10)).toBe(true);
        expect(cacheTooBig(3000, 3000)).toBe(true); // over the total pixel budget
    });

    it('an object too big to cache at the current zoom draws directly', () => {
        installCrispCache();
        const r = new fabric.Rect({ width: 100, height: 100, objectCaching: true });
        const zoom = { value: 1 };
        (r as unknown as { canvas: unknown }).canvas = {
            getZoom: () => zoom.value,
            getRetinaScaling: () => 1,
            viewportTransform: [1, 0, 0, 1, 0, 0],
        };
        r.getTotalObjectScaling = () => new fabric.Point(zoom.value, zoom.value);
        expect(r.shouldCache()).toBe(true);
        zoom.value = 64; // 6400 %: a 6400 px cache side
        expect(r.shouldCache()).toBe(false);
    });
});

describe('scene <-> client px (floats and note pins)', () => {
    const shown = (c: ReturnType<typeof fakeCanvas>) => {
        // the 1000 px page is shown 500 CSS px wide at (100, 50)
        c.upperCanvasEl.getBoundingClientRect = () =>
            ({ left: 100, top: 50, width: 500, height: 400 }) as DOMRect;
        return c;
    };

    it('maps through the viewport (zoom 2, pan 30 / 40) and the fit scale', () => {
        const c = shown(fakeCanvas());
        c.viewportTransform = [2, 0, 0, 2, 30, 40];
        // scene (10, 20) -> canvas (50, 80) -> CSS × 0.5 -> client (125, 90)
        expect(sceneToClient(c, { x: 10, y: 20 })).toEqual({ x: 125, y: 90 });
        expect(clientToScene(c, { x: 125, y: 90 })).toEqual({ x: 10, y: 20 });
    });

    it('round-trips while a deep zoom window is drawn', () => {
        const c = shown(fakeCanvas());
        applyWindow(c, { ox: 490, oy: 290, ww: 80, wh: 60, scale: 10, ratio: 20 });
        const at = sceneToClient(c, { x: 500, y: 300 })!;
        const back = clientToScene(c, at)!;
        expect(back.x).toBeCloseTo(500);
        expect(back.y).toBeCloseTo(300);
    });

    it('null without an element on screen', () => {
        const c = fakeCanvas();
        (c as { upperCanvasEl: unknown }).upperCanvasEl = undefined;
        expect(sceneToClient(c, { x: 0, y: 0 })).toBeNull();
        expect(clientToScene(c, { x: 0, y: 0 })).toBeNull();
    });
});
