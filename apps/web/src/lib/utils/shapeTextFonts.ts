/**
 * Font upkeep for text shapes (sticky notes, text rectangles, …). Installed once per canvas.
 *
 * - When web fonts finish loading, every text shape re-measures its text and re-fits, so lines
 *   are wrapped with the real glyph widths instead of the fallback font's.
 * - Text shapes that arrive from JSON (reload / undo) start loading their font.
 *
 * Formatting UI is NOT here: text shapes use the app's one text float (FloatingTextToolbar).
 */
import { cache } from 'fabric';
import type * as fabric from 'fabric';

import { injectFontStyles, loadFont } from './shapeFonts';
import type { TextShapeGroup, TextShapeParts } from './textShape.types';

export interface ShapeTextFontsApi {
    getParts: (group: TextShapeGroup) => TextShapeParts;
    /** re-wrap the text and grow the shape if needed */
    fit: (group: TextShapeGroup) => void;
}

const installed = new WeakSet<object>();

export function installShapeTextFonts(canvas: fabric.Canvas, api: ShapeTextFontsApi) {
    if (!canvas || installed.has(canvas)) return;
    if (!canvas.wrapperEl) return;
    installed.add(canvas);

    injectFontStyles();

    const refitAll = () => {
        // canvas disposed (mode switch): stop listening
        if (!canvas.wrapperEl?.isConnected) {
            document.fonts?.removeEventListener?.('loadingdone', refitAll);
            return;
        }

        // a font arrived: glyph widths measured with the fallback are stale (BUG-237, P8; refills lazily)
        cache.clearFontCache();
        canvas
            .getObjects()
            .filter((o): o is TextShapeGroup => !!(o as TextShapeGroup).isTextShape)
            .forEach((g) => {
                api.getParts(g).text?.initDimensions?.();
                api.fit(g);
            });

        canvas.requestRenderAll();
    };
    document.fonts?.addEventListener?.('loadingdone', refitAll);

    canvas.on('object:added', (e) => {
        const t = e?.target as TextShapeGroup | undefined;
        if (!t?.isTextShape) return;
        const family = api.getParts(t).text?.fontFamily;
        if (family) void loadFont(family);
    });
}
