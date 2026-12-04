/** Browsers refuse (or silently blank) canvases with a side much larger than this. */
export const MAX_BACKSTORE_PX = 8192;

/**
 * Device px per CSS px the design board draws at: the screen's density (BUG-108: sharp at any zoom, no bitmap
 * bigger than what is shown), lowered only when a buffer `side` CSS px long would pass `MAX_BACKSTORE_PX`.
 * Export is not affected: it renders at its own multiplier.
 */
export const boardDensity = (dpr: number, side: number): number =>
    Math.min(dpr > 1 ? dpr : 1, MAX_BACKSTORE_PX / Math.max(1, side));
