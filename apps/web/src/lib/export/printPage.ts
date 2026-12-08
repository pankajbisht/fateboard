import type * as fabric from 'fabric';
import { exportScale } from '@/lib/canvas/renderRatio';
import { normalizePageSetup } from '@/lib/document/pageSetup';
import { pageFrameExtent } from '@/lib/document/printMarks';
import { whenImagesReady } from '@/lib/imageReady';
import { paintCropMarks, type Box } from './exportBounds';
import { rgbaOverWhite, type PdfPage } from './pdf';

/**
 * One page of the editor canvas, ready for a print PDF (Export > PDF, 2026-12-01): the page plus its bleed
 * (and, with crop marks, the slug and marks), rendered at `dpi` on white, helpers hidden, as a JPEG or an RGB
 * picture. Page px are CSS px (96 per inch); PDF points are 72 per inch.
 */
export interface PrintOptions {
    dpi: number;
    bleed: boolean;
    cropMarks: boolean;
    /** JPEG quality 0–1, or 'lossless' (deflated RGB: bigger, no artefacts on line art) */
    quality: number | 'lossless';
}

const PT_PER_PX = 0.75;
/** Browsers refuse bigger canvases (and a 300 dpi poster would exhaust memory). */
const MAX_SIDE = 12000;

type Printable = fabric.Canvas & { pageSetup?: unknown };

function render(canvas: Printable, region: Box, multiplier: number): HTMLCanvasElement {
    const vpt = canvas.viewportTransform ? ([...canvas.viewportTransform] as fabric.TMat2D) : null;
    const hidden = canvas.getObjects().filter((o) => o.excludeFromExport && o.visible);
    hidden.forEach((o) => (o.visible = false));
    try {
        canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
        return canvas.toCanvasElement(multiplier, region);
    } finally {
        hidden.forEach((o) => (o.visible = true));
        if (vpt) canvas.setViewportTransform(vpt);
        canvas.requestRenderAll();
    }
}

const blobBytes = async (out: HTMLCanvasElement, quality: number) => {
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/jpeg', quality));
    if (!blob) throw new Error('The page could not be turned into a picture.');
    return new Uint8Array(await blob.arrayBuffer());
};

/** The current page as a PDF page. Rejects when the browser cannot draw it. */
export async function printCurrentPage(canvas: Printable, o: PrintOptions): Promise<PdfPage> {
    await whenImagesReady(canvas.getObjects());
    const setup = normalizePageSetup(canvas.pageSetup);
    const bleed = o.bleed || o.cropMarks ? setup.bleed : 0;
    const extent = o.cropMarks ? pageFrameExtent(setup, { frames: true, marks: true }) : bleed;
    const w = canvas.getWidth();
    const h = canvas.getHeight();
    const region: Box = {
        left: -extent,
        top: -extent,
        width: w + 2 * extent,
        height: h + 2 * extent,
    };
    const multiplier = exportScale(
        Math.min(o.dpi / 96, MAX_SIDE / region.width, MAX_SIDE / region.height),
        region.width,
        region.height,
    );

    const scene = render(canvas, region, multiplier);
    const out = document.createElement('canvas');
    out.width = scene.width;
    out.height = scene.height;
    const ctx = out.getContext('2d', { willReadFrequently: o.quality === 'lossless' });
    if (!ctx) throw new Error('Could not draw the page.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(scene, 0, 0);
    scene.width = 0;
    scene.height = 0;
    if (o.cropMarks)
        paintCropMarks(ctx, canvas, region, { x: 0, y: 0, w: out.width, h: out.height });

    const image =
        o.quality === 'lossless'
            ? {
                  width: out.width,
                  height: out.height,
                  rgb: rgbaOverWhite(ctx.getImageData(0, 0, out.width, out.height).data),
              }
            : { jpeg: await blobBytes(out, o.quality), width: out.width, height: out.height };
    out.width = 0;
    out.height = 0;

    // boxes in points from the bottom left; the media box is the whole region
    const pt = (px: number) => px * PT_PER_PX;
    const trim: [number, number, number, number] = [pt(extent), pt(extent), pt(w), pt(h)];
    const bleedBox: [number, number, number, number] = [
        pt(extent - bleed),
        pt(extent - bleed),
        pt(w + 2 * bleed),
        pt(h + 2 * bleed),
    ];
    return {
        image,
        pageWidth: pt(region.width),
        pageHeight: pt(region.height),
        ...(extent > 0 ? { trimBox: trim, bleedBox } : {}),
    };
}
