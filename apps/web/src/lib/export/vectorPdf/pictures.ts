/** Pixels for the vector PDF: pictures of the page, and whatever PDF cannot draw. */
import type { Picture } from './pdfDoc';
import { exportScale } from '@/lib/canvas/renderRatio';

/** JPEG quality 0–1, or 'lossless'. */
export type PictureQuality = number | 'lossless';
const MAX_SIDE = 12000;

export function sheet(w: number, h: number): CanvasRenderingContext2D {
    const canvas = document.createElement('canvas');
    const k = exportScale(1, w, h); // iPhone / iPad: not past one canvas (callers scale to the sheet)
    canvas.width = Math.min(MAX_SIDE, Math.max(1, Math.floor(w * k + (k < 1 ? 0 : 0.5))));
    canvas.height = Math.min(MAX_SIDE, Math.max(1, Math.floor(h * k + (k < 1 ? 0 : 0.5))));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not draw the page.');
    return ctx;
}

function jpegBytes(canvas: HTMLCanvasElement, quality: number): Uint8Array {
    const base64 = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
    return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

/** A drawn sheet as a PDF picture; null when nothing is on it. See-through ones keep their alpha, without JPEG edges. */
export function toPicture(ctx: CanvasRenderingContext2D, quality: PictureQuality): Picture | null {
    const { width, height } = ctx.canvas;
    const px = ctx.getImageData(0, 0, width, height).data;
    const alpha = new Uint8Array(width * height);
    let [opaque, empty] = [true, true];
    for (let i = 0; i < alpha.length; i++) {
        const a = px[i * 4 + 3]!;
        alpha[i] = a;
        if (a < 255) opaque = false;
        if (a > 0) empty = false;
    }
    if (empty) return null;
    if (opaque && quality !== 'lossless')
        return { width, height, jpeg: jpegBytes(ctx.canvas, quality) };
    const rgb = new Uint8Array(width * height * 3);
    for (let i = 0; i < alpha.length; i++)
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = px[i * 4 + c]!;
    return { width, height, rgb, ...(opaque ? {} : { alpha }) };
}
