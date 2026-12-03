import { useEffect, useLayoutEffect, useRef } from 'react';
import { useStore } from '@store';
import type * as fabric from 'fabric';
import { applyWindow, visibleWindow, windowCovers, windowOf } from '@/lib/canvas/deepZoom';
import { keepCentre } from '@/lib/canvas/pageFit';

type Size = { width: number; height: number };

/**
 * DESIGN board canvas size (CanvasBoard is the one geometry owner, BUG-007 / Q2): the canvas is exactly the
 * page (W × H document px) with an identity viewport. Its pixel buffer is the part of the board in view, page and
 * pasteboard (lib/canvas/deepZoom: BUG-221, BUG-234), re-placed when the zoom changes or a scroll leaves it.
 *
 * A layout effect: the page frame and the canvas resize in the same paint (BUG-146). Also opens the page view
 * (`useOpenPageView` below).
 */
export function useDesignCanvasSize(
    canvas: fabric.Canvas | null,
    o: {
        isWhiteboard: boolean;
        size: Size | null | undefined;
        display: Size | null | undefined;
        scroll: { x: number; y: number };
        /** The board's scroll element: read in the effect, after the zoom re-centring wrote it. */
        scroller?: HTMLElement | null;
        view: { w: number; h: number };
        art: { x: number; y: number };
        stage: { w: number; h: number };
    },
): void {
    const { isWhiteboard, size, display, scroll, view, art, stage } = o;
    // a page opening (board measured, page size changed) gets its opening zoom
    useOpenPageView(canvas, isWhiteboard, size, view.w > 0 && view.h > 0);
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const follow = JSON.stringify([size, display, scroll, view, art, stage]);

    useLayoutEffect(() => {
        if (isWhiteboard || !canvas || !size || !display) return;
        const resized = canvas.getWidth() !== size.width || canvas.getHeight() !== size.height;
        if (resized)
            canvas.setDimensions(
                { width: size.width, height: size.height },
                { backstoreOnly: true },
            );
        // design zoom is the CSS size (rulers / export)
        if (canvas.viewportTransform.some((v, i) => v !== (i === 0 || i === 3 ? 1 : 0)))
            canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);

        const board = {
            scroll: o.scroller
                ? { x: o.scroller.scrollLeft, y: o.scroller.scrollTop }
                : { x: scroll.x, y: scroll.y },
            view,
            art,
            stage,
            page: { w: size.width, h: size.height },
            scale: display.width / size.width,
            dpr,
        };
        const drawn = windowOf(canvas);
        if (!resized && drawn && windowCovers(drawn, board)) return; // the browser scrolls it, no redraw
        const win = visibleWindow(board);
        if (win) applyWindow(canvas, win);
    }, [canvas, isWhiteboard, dpr, follow]); // eslint-disable-line react-hooks/exhaustive-deps -- geometry by value (`follow`), not by object identity
}

/**
 * DESIGN board: a zoom or a resize keeps the middle of the view where it is; a page that was just opened or
 * resized starts centred (Page `applyPageSize` then scrolls a tall one to its top). Call before
 * `useDesignCanvasSize`, which reads the scroll position this writes.
 */
export function useKeepBoardView(o: {
    isWhiteboard: boolean;
    size: Size | null | undefined;
    scroller: HTMLElement | null;
    view: { w: number; h: number };
    art: { x: number; y: number };
    scale: number;
}): void {
    const { isWhiteboard, size, scroller, view, art, scale } = o;
    // read while rendering: once a smaller stage is in the DOM the browser has already clamped the scroll
    const scroll = scroller ? { x: scroller.scrollLeft, y: scroller.scrollTop } : { x: 0, y: 0 };
    const page = `${size?.width}x${size?.height}`;
    const prev = useRef<{ page: string; view: typeof view; art: typeof art; scale: number }>(null);

    useLayoutEffect(() => {
        if (isWhiteboard || !scroller || !size || !view.w || !view.h) return;
        const was = prev.current;
        prev.current = { page, view, art, scale };
        const to =
            was?.page === page
                ? keepCentre({ ...was, scroll }, { view, art, scale })
                : {
                      x: art.x + (size.width * scale - view.w) / 2,
                      y: art.y + (size.height * scale - view.h) / 2,
                  };
        scroller.scrollLeft = to.x;
        scroller.scrollTop = to.y;
    }, [isWhiteboard, scroller, page, view.w, view.h, art.x, art.y, scale]); // eslint-disable-line react-hooks/exhaustive-deps -- geometry by value, not by object identity
}

/**
 * Opening a page on the design board: when the board is first measured and when the page size changes, the
 * Page slice's `applyPageSize` sets the opening zoom (portrait pages a bit taller than the board, top first;
 * lib/canvas/pageFit `openZoom`). A window resize keeps the user's zoom.
 */
export function useOpenPageView(
    canvas: fabric.Canvas | null,
    isWhiteboard: boolean,
    size: Size | null | undefined,
    measured: boolean,
): void {
    useEffect(() => {
        if (isWhiteboard || !canvas || !size || !measured) return;
        useStore.getState().applyPageSize?.();
    }, [canvas, isWhiteboard, size?.width, size?.height, measured]); // eslint-disable-line react-hooks/exhaustive-deps -- the size by value, not by object identity
}
