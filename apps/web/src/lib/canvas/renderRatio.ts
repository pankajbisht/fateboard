/** Browsers refuse (or silently blank) canvases with a side much larger than this. */
export const MAX_BACKSTORE_PX = 8192;

/** iPhone / iPad Safari before iOS 18 blanks a canvas above this many pixels (docs/LIMITATIONS.md, BUG-238). */
export const MAX_BACKSTORE_AREA = 16_777_216;

type Nav = { userAgent?: string; platform?: string; maxTouchPoints?: number } | undefined;

/** An iPhone or iPad; iPadOS Safari asking for desktop sites says "Mac", but a Mac has no touch screen. */
export const isAppleTouch = (nav: Nav = globalThis.navigator): boolean =>
    !!nav &&
    (/iPhone|iPad|iPod/.test(nav.userAgent ?? '') ||
        (/Mac/.test(nav.platform ?? '') && (nav.maxTouchPoints ?? 0) > 1));

/** The most device px one canvas may hold: limited on Apple touch devices only (owner 2026-12-05). */
const areaLimit = () => (isAppleTouch() ? MAX_BACKSTORE_AREA : Infinity);

/**
 * Device px per CSS px the design board draws at: the screen's density (BUG-108: sharp at any zoom, no bitmap
 * bigger than what is shown), lowered only when a buffer `w` × `h` CSS px would pass `MAX_BACKSTORE_PX` a side or
 * `maxArea` in all (+2 px a side: the window rounds out to whole device px).
 * Export is not affected: it renders at its own multiplier.
 */
export const boardDensity = (dpr: number, w: number, h = w, maxArea = areaLimit()): number =>
    Math.min(
        dpr > 1 ? dpr : 1,
        MAX_BACKSTORE_PX / Math.max(1, w, h),
        Math.sqrt(maxArea / ((Math.max(1, w) + 2) * (Math.max(1, h) + 2))),
    );

/**
 * `scale` lowered so that a picture `w` × `h` at that scale fits one canvas. Only iPhone / iPad have an area
 * limit: past it an export comes out blank (BUG-316).
 */
export const exportScale = (scale: number, w: number, h: number, maxArea = areaLimit()): number =>
    Math.min(scale, Math.sqrt(maxArea / (Math.max(1, w) * Math.max(1, h))));
