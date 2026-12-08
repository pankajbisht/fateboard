import type { Canvas } from 'fabric';

type Bind = ((canvas: Canvas) => () => void) | undefined;
type Features = { bindPageLayers?: Bind; bindDocument?: Bind; bindComic?: Bind };

/**
 * Binds the features that live on a new canvas; the returned function releases them all, so a design ↔
 * whiteboard switch leaves no listener or store subscription behind (BUG-244).
 */
export function bindCanvasFeatures(store: Features, canvas: Canvas): () => void {
    const offs = [
        store.bindPageLayers?.(canvas), // page layers + compositor (createPageLayersSlice)
        store.bindDocument?.(canvas), // page setup, master pages, page numbers
        store.bindComic?.(canvas), // comic panel frames keep their areas in step
    ];
    return () => offs.forEach((off) => off?.());
}
