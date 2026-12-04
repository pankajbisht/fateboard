/**
 * One page of the editor as a page of drawn PDF (2026-12-03). Every object runs its own `render` against `PdfContext`;
 * an object, or one part of a group, that PDF cannot draw the same way (shadow, blur, clip path, inner shadow, conic or
 * see-through gradient, pattern, brush marks) becomes a picture of just that object at `dpi`. A page whose layers have
 * opacity, blending, clipping or masks becomes one picture, as in the normal PDF.
 */
import * as fabric from 'fabric';
import { normalizePageSetup } from '@/lib/document/pageSetup';
import { cropMarkLines, pageFrameExtent } from '@/lib/document/printMarks';
import { whenImagesReady } from '@/lib/imageReady';
import { stackOf, strokeOverflow } from '@/lib/paintStack';
import { isLayerVisible, leafOrder, normalizeLayers, resolveLayerId } from '@/lib/canvas/docLayers';
import { isolates } from '@/lib/canvas/layerIsolate';
import { planLayers } from '@/lib/canvas/layerPlan';
import { printCurrentPage, type PrintOptions } from '../printPage';
import type { Glyphs } from './glyphs';
import { times, type M } from './matrix';
import { PdfContext } from './pdfContext';
import type { Box4, DrawnPage, Picture } from './pdfDoc';
import { parseRgba } from './pdfPaint';
import { sheet, toPicture } from './pictures';

type Obj = fabric.FabricObject;
type Ctx = CanvasRenderingContext2D;
type Printable = fabric.Canvas & { pageSetup?: unknown; docLayers?: unknown };

const PT = 0.75; // points per page px
const SHAPES = /^(rect|circle|ellipse|triangle|line|polygon|polyline|path)$/i;
const TEXTS = /^(text|i-?text|textbox)$/i;
const typeOf = (o: Obj) => (o.type ?? '').toLowerCase();

const plainColor = (v: unknown) => !v || typeof v === 'string';
/** Plain colors, and linear / radial gradients without see-through colors. */
const drawable = (v: unknown) =>
    plainColor(v) ||
    (v instanceof fabric.Gradient &&
        (v.type as string) !== 'conic' &&
        v.colorStops.every((s) => parseRgba(s.color).alpha === 1));

/** Can PDF draw this object's own paint exactly? (A group: its own, its parts are asked one by one.) */
export function drawsAsVector(o: Obj): boolean {
    const type = typeOf(o);
    if (o.shadow || o.clipPath || (o as Obj & { layerBlur?: number }).layerBlur) return false;
    if (o.globalCompositeOperation && o.globalCompositeOperation !== 'source-over') return false;
    if (type === 'group' || type === 'image') return !stackOf(o);
    const paints = TEXTS.test(type) ? plainColor : drawable;
    if (!TEXTS.test(type) && !SHAPES.test(type)) return false;
    if (!paints(o.fill) || !paints(o.stroke)) return false;
    const s = stackOf(o);
    if (s?.inner) return false;
    return [...(s?.fills ?? []), ...(s?.strokes ?? [])].every(
        (l) => !l.gradient || (!TEXTS.test(type) && drawable(toLive(l.gradient))),
    );
}
const toLive = (g: { type: string; stops: { offset: number; color: string }[] }) =>
    new fabric.Gradient({ type: g.type as 'linear', colorStops: g.stops });

const partsOf = (o: Obj): Obj[] => (o instanceof fabric.Group ? o.getObjects() : []);

/** Fabric's box of an object plus what it draws outside of it (page px). */
function reach(o: Obj): fabric.TBBox {
    o.setCoords();
    const b = o.getBoundingRect();
    const { x, y } = o.getObjectScaling();
    const k = Math.max(x, y, 1);
    const shadow = o.shadow;
    const more =
        strokeOverflow(o) * k +
        ((o as Obj & { layerBlur?: number }).layerBlur ?? 0) * 3 * k +
        (shadow
            ? (shadow.blur * 1.5 + Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY))) * k
            : 0) +
        (TEXTS.test(typeOf(o)) ? (o as fabric.FabricText).fontSize * k * 0.5 : 2);
    const boxes = [b, ...partsOf(o).map(reach)];
    const left = Math.min(...boxes.map((r) => r.left)) - more;
    const top = Math.min(...boxes.map((r) => r.top)) - more;
    return {
        left,
        top,
        width: Math.max(...boxes.map((r) => r.left + r.width)) + more - left,
        height: Math.max(...boxes.map((r) => r.top + r.height)) + more - top,
    };
}

export interface VectorOptions extends PrintOptions {
    glyphs: Glyphs;
    /** The master page's objects under this page. */
    underlay?: Obj[];
}

/** `o.render` drawn on a sheet of its own; `region` is the part of the page that counts. */
function pictureOf(
    o: Obj,
    render: (ctx: Ctx) => void,
    alpha: number,
    region: fabric.TBBox,
    opts: VectorOptions,
) {
    const b = reach(o);
    const left = Math.max(region.left, b.left);
    const top = Math.max(region.top, b.top);
    const width = Math.min(region.left + region.width, b.left + b.width) - left;
    const height = Math.min(region.top + region.height, b.top + b.height) - top;
    if (!(width > 0 && height > 0)) return null;
    const px = sheet((width * opts.dpi) / 96, (height * opts.dpi) / 96);
    px.setTransform(px.canvas.width / width, 0, 0, px.canvas.height / height, 0, 0);
    px.translate(-left, -top);
    if (o.group) px.transform(...o.group.calcTransformMatrix());
    px.globalAlpha = alpha; // a shadow shows through a half-transparent object, as on the board
    render(px);
    const picture = toPicture(px, opts.quality);
    return picture && { picture, left, top, width, height };
}

/** Objects' methods replaced while the page is drawn; `undo` gives them back. */
function redirect(roots: Obj[], pdf: PdfContext, base: M, region: fabric.TBBox, o: VectorOptions) {
    const changed: Obj[] = [];
    const box: Box4 = [0, 0, region.width * PT, region.height * PT];
    const visit = (obj: Obj) => {
        const own = obj as Obj & Record<string, unknown>;
        const render = obj.render;
        changed.push(obj);
        if (!drawsAsVector(obj)) {
            own.render = (ctx: Ctx) => {
                if ((ctx as unknown) !== pdf) return render.call(obj, ctx);
                const shot = pictureOf(
                    obj,
                    (px) => render.call(obj, px),
                    pdf.globalAlpha,
                    region,
                    o,
                );
                if (!shot) return;
                // the picture is in page px, wherever in a group the object is
                pdf.save();
                pdf.setMatrix(base);
                pdf.globalAlpha = 1;
                pdf.picture(shot.picture, shot.left, shot.top, shot.width, shot.height);
                pdf.restore();
            };
            return;
        }
        // what the board draws through a bitmap gets its opacity as a whole; the rest paint by paint
        const whole = obj.shouldCache();
        own.shouldCache = () => false; // straight onto the page
        if (whole)
            own.render = (ctx: Ctx) => {
                const { opacity } = obj;
                if ((ctx as unknown) !== pdf || !(opacity > 0) || pdf.globalAlpha * opacity >= 1)
                    return render.call(obj, ctx);
                obj.opacity = 1;
                try {
                    pdf.group(opacity, box, () => render.call(obj, ctx));
                } finally {
                    obj.opacity = opacity;
                }
            };
        partsOf(obj).forEach(visit);
    };
    roots.forEach(visit);
    return () => {
        for (const obj of changed) {
            const own = obj as Obj & Record<string, unknown>;
            delete own.render;
            delete own.shouldCache;
            obj.dirty = true;
        }
    };
}

const asPicturePage = async (canvas: Printable, o: VectorOptions): Promise<DrawnPage> => {
    const { image, ...page } = await printCurrentPage(canvas, o);
    const picture = image as Picture;
    const size = [page.pageWidth, page.pageHeight].map((v) => v.toFixed(2));
    return {
        ...page,
        content: `q ${size[0]} 0 0 ${size[1]} 0 0 cm /Im1 Do Q`,
        names: new Map([['Im1', { kind: 'XObject', picture }]]),
    };
};

/** The current page, drawn. Rejects when the browser cannot draw it. */
export async function vectorCurrentPage(canvas: Printable, o: VectorOptions): Promise<DrawnPage> {
    const all = [...(o.underlay ?? []), ...canvas.getObjects()].filter(
        (x) => x.visible && !x.excludeFromExport,
    );
    await whenImagesReady(all);
    const layers = normalizeLayers(canvas.docLayers);
    const simple = planLayers(layers).every((s) => s.kind === 'leaf') && !all.some(isolates);
    if (!simple) return asPicturePage(canvas, o);

    const bottom = leafOrder(layers)[0] ?? '';
    const under = new Set(o.underlay ?? []);
    const objects = all.filter(
        (x) => under.has(x) || isLayerVisible(layers, resolveLayerId(x, layers, bottom)),
    );
    const setup = normalizePageSetup(canvas.pageSetup);
    const bleed = o.bleed || o.cropMarks ? setup.bleed : 0;
    const extent = o.cropMarks ? pageFrameExtent(setup, { frames: true, marks: true }) : bleed;
    const [w, h] = [canvas.getWidth(), canvas.getHeight()];
    const region = { left: -extent, top: -extent, width: w + 2 * extent, height: h + 2 * extent };
    // page px, y down → points, y up, the region's corner at the origin
    const base = times([PT, 0, 0, -PT, 0, region.height * PT], [1, 0, 0, 1, extent, extent]);

    const pdf = new PdfContext(base, o.glyphs, o);
    const ctx = pdf as unknown as Ctx;
    pdf.fillStyle = '#ffffff';
    pdf.fillRect(region.left, region.top, region.width, region.height);

    const vpt = [...canvas.viewportTransform] as fabric.TMat2D;
    const { enableRetinaScaling, skipOffscreen, backgroundColor, backgroundImage } = canvas;
    const lent = objects.filter((x) => !x.canvas);
    const undo = redirect(objects, pdf, base, region, o);
    try {
        // pictures of objects come out of Fabric's caches: these follow the zoom of the canvas
        Object.assign(canvas, { enableRetinaScaling: false, skipOffscreen: false });
        canvas.viewportTransform = [o.dpi / 96, 0, 0, o.dpi / 96, 0, 0];
        lent.forEach((x) => (x.canvas = canvas));
        if (typeof backgroundColor === 'string' && backgroundColor && !backgroundImage) {
            pdf.fillStyle = backgroundColor;
            pdf.fillRect(0, 0, w, h);
        } else if (backgroundColor || backgroundImage) {
            const px = sheet((w * o.dpi) / 96, (h * o.dpi) / 96);
            px.scale(px.canvas.width / w, px.canvas.height / h);
            canvas.viewportTransform = [1, 0, 0, 1, 0, 0];
            canvas._renderBackground(px);
            canvas.viewportTransform = [o.dpi / 96, 0, 0, o.dpi / 96, 0, 0];
            const picture = toPicture(px, o.quality);
            if (picture) pdf.picture(picture, 0, 0, w, h);
        }
        pdf.fillStyle = '#000000';
        for (const x of objects) x.render(ctx);
    } finally {
        undo();
        lent.forEach((x) => (x.canvas = undefined));
        Object.assign(canvas, { enableRetinaScaling, skipOffscreen });
        canvas.viewportTransform = vpt;
        canvas.requestRenderAll();
    }
    if (o.cropMarks) {
        pdf.strokeStyle = '#000000';
        pdf.lineWidth = 1;
        pdf.beginPath();
        for (const [x1, y1, x2, y2] of cropMarkLines(w, h, setup)) {
            pdf.moveTo(x1, y1);
            pdf.lineTo(x2, y2);
        }
        pdf.stroke();
    }
    const pt = (from: number, width: number, height: number): Box4 =>
        [from, from, width, height].map((v) => v * PT) as Box4;
    return {
        ...pdf.result(),
        pageWidth: region.width * PT,
        pageHeight: region.height * PT,
        ...(extent > 0
            ? {
                  trimBox: pt(extent, w, h),
                  bleedBox: pt(extent - bleed, w + 2 * bleed, h + 2 * bleed),
              }
            : {}),
    };
}
