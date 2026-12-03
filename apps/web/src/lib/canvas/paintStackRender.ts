/**
 * Draws an object's `paintStack` (lib/paintStack) and gradient strokes. Installed once by `installPaintStack`, from
 * RootLayout next to layer blur, so the board, thumbnails, PNG / JPG / PDF / video (all go through `render`) and SVG
 * show the same thing.
 *
 * - Each extra paint is one more pass of the object's own fill or stroke routine with another paint swapped in, so
 *   every shape and text works without knowing about it.
 * - An object with extra paints always has its own cache: shadow and opacity then apply to the whole, not per pass.
 * - The inner shadow is made offscreen from the object's silhouette with canvas shadows (no `ctx.filter`: Safari). It
 *   belongs to the object and turns with it.
 * - Gradient strokes: Fabric draws them through a small bitmap pattern that is blurred when zoomed and in the wrong
 *   place with `strokeUniform`. Here the gradient is turned into pixel coordinates instead.
 */
import * as fabric from 'fabric';
import { toRgba, type ShadowStyle } from '@/lib/fillStyle';
import { hasFill } from '@/lib/paintToggle';
import { stackOf, strokeOverflow, type PaintLayer, type PaintStack } from '@/lib/paintStack';
import { installConicGradient } from './conicGradient';
import { matrixScale } from './layerBlur';
import {
    fillerOf,
    isPercent,
    pixelGradient,
    shown,
    svgStroke,
    withPaint,
    type Coords,
    type Obj,
} from './paintStackShared';
import { stackSvg, type SvgOptions } from './paintStackSvg';

type Ctx = CanvasRenderingContext2D;

const INSTALLED = '__fbPaintStack';
/** An inner shadow's offscreen picture is never larger than this (the blur hides the down-scale). */
const MAX_SIDE = 2048;

/* --------------------------------- canvas -------------------------------- */

/** Objects being drawn as a plain silhouette (a clip path, the inner shadow's mask): no extra paints. */
const silhouettes = new WeakSet<Obj>();
function asSilhouette(o: Obj, draw: () => void) {
    if (silhouettes.has(o)) return draw();
    silhouettes.add(o);
    try {
        draw();
    } finally {
        silhouettes.delete(o);
    }
}

const passes = (
    o: Obj,
    ctx: Ctx,
    layers: PaintLayer[],
    paint: (l: PaintLayer) => Partial<Obj>,
    draw: () => void,
) => {
    for (const layer of layers) {
        ctx.save();
        ctx.globalAlpha *= layer.opacity;
        withPaint(o, paint(layer), draw);
        ctx.restore();
    }
};

/** The object's fills, inner shadow and strokes, bottom to top, around its own `fill` and `stroke` routines. */
function paintAll(o: Obj, ctx: Ctx, s: PaintStack, fill: () => void, stroke: () => void) {
    const image = o instanceof fabric.FabricImage;
    const fills = () => {
        fill();
        if (!image) passes(o, ctx, shown(s.fills).reverse(), (l) => ({ fill: fillerOf(l) }), fill);
        if (s.inner && (image || hasFill(o as never) || shown(s.fills).length))
            drawInnerShadow(o, ctx, s.inner);
    };
    const strokes = () => {
        strokeLayers(o, ctx, s, stroke);
        stroke();
    };
    const order = o.paintFirst === 'stroke' ? [strokes, fills] : [fills, strokes];
    order.forEach((draw) => draw());
}

const strokeLayers = (o: Obj, ctx: Ctx, s: PaintStack, stroke: () => void) =>
    passes(
        o,
        ctx,
        shown(s.strokes).reverse(),
        (l) => ({ stroke: fillerOf(l), strokeWidth: (l as PaintStack['strokes'][number]).width }),
        stroke,
    );

type Box = { x: number; y: number; w: number; h: number };

/** The part of the object's box (with room for the shadow) that can show on this context, in its pixels. */
function visibleBox(o: Obj, ctx: Ctx, t: DOMMatrix, pad: number): Box | null {
    const [hw, hh] = [(o.width + (o.strokeWidth || 0)) / 2, (o.height + (o.strokeWidth || 0)) / 2];
    const at = (x: number, y: number) => [t.a * x + t.c * y + t.e, t.b * x + t.d * y + t.f];
    const corners = [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)];
    const span = (i: 0 | 1, size: number) => {
        const values = corners.map((c) => c[i]!);
        const from = Math.floor(Math.max(Math.min(...values), 0) - pad);
        return [from, Math.ceil(Math.min(Math.max(...values), size) + pad) - from] as const;
    };
    const [x, w] = span(0, ctx.canvas?.width ?? 0);
    const [y, h] = span(1, ctx.canvas?.height ?? 0);
    return w > 2 * pad && h > 2 * pad ? { x, y, w, h } : null;
}

function sheet(w: number, h: number) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas.getContext('2d');
}

function drawInnerShadow(o: Obj, ctx: Ctx, s: ShadowStyle) {
    const t = ctx.getTransform?.();
    if (!t) return;
    const blur = s.blur * matrixScale(t);
    const dx = t.a * s.offsetX + t.c * s.offsetY;
    const dy = t.b * s.offsetX + t.d * s.offsetY;
    const pad = Math.ceil(blur + Math.max(Math.abs(dx), Math.abs(dy))) + 2;
    const box = visibleBox(o, ctx, t, pad);
    if (!box) return;
    const k = Math.min(1, MAX_SIDE / Math.max(box.w, box.h));
    const [w, h] = [Math.ceil(box.w * k), Math.ceil(box.h * k)];
    const shape = sheet(w, h);
    const shade = sheet(w, h);
    if (!shape || !shade) return;

    shape.setTransform(k * t.a, k * t.b, k * t.c, k * t.d, k * (t.e - box.x), k * (t.f - box.y));
    asSilhouette(o, () =>
        withPaint(o, { fill: '#000000', stroke: null }, () => {
            const text = o instanceof fabric.FabricText ? o : null;
            if (text) text._setTextStyles(shape);
            if (text) text._renderText(shape);
            else o._render(shape);
        }),
    );

    // everything that is not the (moved, blurred) shape …
    shade.fillStyle = toRgba(s.color, s.opacity);
    shade.fillRect(0, 0, w, h);
    shade.globalCompositeOperation = 'destination-out';
    shade.shadowColor = '#000000';
    shade.shadowBlur = blur * k;
    shade.shadowOffsetX = 2 * w + dx * k; // the shape itself stays outside the sheet: only its shadow lands
    shade.shadowOffsetY = dy * k;
    shade.drawImage(shape.canvas, -2 * w, 0);
    // … kept only inside the shape
    shade.shadowColor = 'transparent';
    shade.globalCompositeOperation = 'destination-in';
    shade.drawImage(shape.canvas, 0, 0);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.shadowColor = 'transparent';
    ctx.drawImage(shade.canvas, box.x, box.y, box.w, box.h);
    ctx.restore();
}

/* --------------------------------- install ------------------------------- */

type Proto = Record<string, unknown> & {
    _renderPaintInOrder: (ctx: Ctx) => void;
    _setStrokeStyles: (ctx: Ctx, decl: Pick<Obj, 'stroke'>) => void;
    needsItsOwnCache: () => boolean;
    willDrawShadow: () => boolean;
    drawObject: (ctx: Ctx, forClipping: boolean | undefined, context: object) => void;
    _getCacheCanvasDimensions: () => {
        width: number;
        height: number;
        zoomX: number;
        zoomY: number;
    };
    _createBaseSVGMarkup: (markup: string[], options?: SvgOptions) => string;
};

/** Patch Fabric once (before any canvas draws). Idempotent. */
export function installPaintStack(): void {
    installConicGradient();
    const proto = fabric.FabricObject.prototype as unknown as Proto;
    if (proto[INSTALLED]) return;
    proto[INSTALLED] = true;

    const inOrder = proto._renderPaintInOrder;
    proto._renderPaintInOrder = function (this: Obj, ctx) {
        const s = silhouettes.has(this) ? null : stackOf(this);
        if (!s) return inOrder.call(this, ctx);
        paintAll(
            this,
            ctx,
            s,
            () => this._renderFill(ctx),
            () => this._renderStroke(ctx),
        );
    };

    const text = fabric.FabricText.prototype as unknown as { _renderText: (ctx: Ctx) => void };
    const renderText = text._renderText;
    text._renderText = function (this: fabric.FabricText, ctx) {
        const s = silhouettes.has(this) ? null : stackOf(this);
        if (!s) return renderText.call(this, ctx);
        paintAll(
            this,
            ctx,
            s,
            () => this._renderTextFill(ctx),
            () => this._renderTextStroke(ctx),
        );
    };

    const line = fabric.Line.prototype as unknown as { _render: (ctx: Ctx) => void };
    const renderLine = line._render;
    line._render = function (this: fabric.Line, ctx) {
        const s = silhouettes.has(this) ? null : stackOf(this);
        if (s) strokeLayers(this, ctx, s, () => renderLine.call(this, ctx));
        renderLine.call(this, ctx);
    };

    const strokeStyles = proto._setStrokeStyles;
    proto._setStrokeStyles = function (this: Obj, ctx, decl) {
        const { stroke } = decl;
        if (!isPercent(stroke)) return strokeStyles.call(this, ctx, decl);
        // the context is scaled back for a uniform stroke, so the box is as large as it looks
        const { x, y } = this.strokeUniform ? this.getObjectScaling() : { x: 1, y: 1 };
        const g = pixelGradient(stroke, this.width * x, this.height * y);
        const c = g.coords as Coords;
        const [ox, oy] = [(-this.width * x) / 2, (-this.height * y) / 2];
        Object.assign(c, { x1: c.x1 + ox, x2: c.x2 + ox, y1: c.y1 + oy, y2: c.y2 + oy });
        strokeStyles.call(this, ctx, { ...decl, stroke: '#000000' });
        ctx.strokeStyle = g.toLive(ctx);
    };

    const ownCache = proto.needsItsOwnCache;
    proto.needsItsOwnCache = function (this: Obj) {
        return ownCache.call(this) || !!stackOf(this);
    };

    // a cached parent group is only as large as the boxes of its parts
    const drawsOutside = proto.willDrawShadow;
    proto.willDrawShadow = function (this: Obj) {
        return drawsOutside.call(this) || strokeOverflow(this) > 0;
    };

    const draw = proto.drawObject;
    proto.drawObject = function (this: Obj, ctx, forClipping, context) {
        const go = () => draw.call(this, ctx, forClipping, context);
        return forClipping && stackOf(this) ? asSilhouette(this, go) : go();
    };

    const cacheSize = proto._getCacheCanvasDimensions;
    proto._getCacheCanvasDimensions = function (this: Obj) {
        const dims = cacheSize.call(this);
        let more = strokeOverflow(this);
        if (!more) return dims;
        // the spikes of mitred corners reach further than the stroke is wide
        if (this.strokeLineJoin === 'miter' && /^(path|poly|triangle)/i.test(this.type))
            more *= this.strokeMiterLimit || 1;
        dims.width += Math.ceil((more * dims.zoomX) / (this.strokeUniform ? this.scaleX : 1));
        dims.height += Math.ceil((more * dims.zoomY) / (this.strokeUniform ? this.scaleY : 1));
        return dims;
    };

    const base = proto._createBaseSVGMarkup;
    proto._createBaseSVGMarkup = function (this: Obj, markup, options = {}) {
        const { stroke } = this;
        const go = () => {
            const s = stackOf(this);
            if (!s) return base.call(this, markup, options);
            const look = `opacity: ${this.opacity};${this.visible ? '' : ' visibility: hidden;'}`;
            return base.call(
                this,
                [
                    `<g style="${look}" `,
                    'COMMON_PARTS',
                    '>\n',
                    stackSvg(this, s, options),
                    '</g>\n',
                ],
                { ...options, noStyle: true, withShadow: true, additionalTransform: undefined },
            );
        };
        return isPercent(stroke) && !(this instanceof fabric.FabricText)
            ? withPaint(this, { stroke: svgStroke(stroke, this) }, go)
            : go();
    };
}
