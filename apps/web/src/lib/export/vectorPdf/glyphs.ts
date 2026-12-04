/**
 * Text as outlines for the vector PDF: each letter is drawn once, large, by the browser (so any web, uploaded or system
 * font works, without reading font files) and traced. Coordinates are in em from the start of the base line, y down.
 */
import { simplifyPolyline } from '@/lib/canvas/simplifyPath';
import { isoContour, type XY } from './isoContour';

const EM = 512;
/** Px of the traced letter: finer than print shows. */
const TOLERANCE = 0.1;
const MAX_WIDTH = 15000;
/** Letters that do not change shape or join with their neighbours: Latin, Greek, Cyrillic, CJK, kana, Hangul. */
const SIMPLE =
    /^[\u0020-\u024f\u0370-\u052f\u1e00-\u1fff\u2010-\u2027\u2030-\u205e\u20a0-\u22ff\u3000-\u30ff\u4e00-\u9fff\uac00-\ud7af\uff00-\uffef]*$/;

export type Outline = XY[][];
export interface GlyphRun {
    /** Outline, and where it starts (em from the start of the run). */
    glyphs: { outline: Outline; x: number }[];
    /** The whole run (em). */
    width: number;
    /** The font size. */
    em: number;
}

const sized = (font: string, em = EM) => font.replace(/(\d*\.?\d+)px/, `${em}px`);
const fontPx = (font: string) => Number(/(\d*\.?\d+)px/.exec(font)?.[1] ?? 16);

export function createGlyphs(doc: Document = document) {
    const cache = new Map<string, Outline>();
    const ctx = doc.createElement('canvas').getContext('2d', { willReadFrequently: true });

    /** `font` is sized to EM. */
    const trace = (font: string, text: string): Outline => {
        const key = `${font}|${text}`;
        const known = cache.get(key);
        if (known) return known;
        let outline: Outline = [];
        if (ctx && text.trim()) {
            ctx.font = font;
            // a long run in a joined script is one picture: smaller, so the browser can make it
            const em = Math.floor(EM * Math.min(1, MAX_WIDTH / (ctx.measureText(text).width + 1)));
            const face = sized(font, em);
            ctx.font = face;
            const m = ctx.measureText(text);
            const left = Math.ceil(m.actualBoundingBoxLeft) + 2;
            const up = Math.ceil(m.actualBoundingBoxAscent) + 2;
            const w = left + Math.ceil(m.actualBoundingBoxRight) + 2;
            const h = up + Math.ceil(m.actualBoundingBoxDescent) + 2;
            if (w > 0 && h > 0) {
                ctx.canvas.width = w;
                ctx.canvas.height = h; // (a new size forgets the font)
                ctx.font = face;
                ctx.fillText(text, left, up);
                const rgba = ctx.getImageData(0, 0, w, h).data;
                const alpha = new Uint8Array(w * h);
                for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]!;
                outline = isoContour(alpha, w, h).map((loop) =>
                    simplifyPolyline(
                        [...loop, loop[0]!].map(([x, y]) => ({ x, y })),
                        TOLERANCE,
                    )
                        .slice(0, -1)
                        .map((p): XY => [(p.x - left) / em, (p.y - up) / em]),
                );
            }
        }
        cache.set(key, outline);
        return outline;
    };

    /** The outlines of one run of text in a canvas `font`; null when the browser cannot measure. */
    return (cssFont: string, text: string): GlyphRun | null => {
        if (!ctx) return null;
        const font = sized(cssFont);
        ctx.font = font;
        const width = ctx.measureText(text).width / EM;
        // Arabic, Hebrew, Devanagari…: the browser joins and orders the letters, so the run stays whole
        const pieces = SIMPLE.test(text) ? Array.from(text) : [text];
        let before = '';
        const glyphs = pieces.flatMap((piece) => {
            // kerning: the width up to and including this letter, less its own
            ctx.font = font;
            const x = (ctx.measureText(before + piece).width - ctx.measureText(piece).width) / EM;
            before += piece;
            const outline = trace(font, piece);
            return outline.length ? [{ outline, x }] : [];
        });
        return { glyphs, width, em: fontPx(cssFont) };
    };
}

export type Glyphs = ReturnType<typeof createGlyphs>;
