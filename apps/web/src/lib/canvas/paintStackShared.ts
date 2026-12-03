/** What the two ways an object's extra paints are drawn share: lib/canvas/paintStackRender (canvas), paintStackSvg. */
import * as fabric from 'fabric';
import { toFabricGradient } from '@/lib/fillStyle';
import type { PaintLayer } from '@/lib/paintStack';
import { isConic } from './conicGradient';

export type Obj = fabric.FabricObject;
type Gradient = fabric.Gradient<'linear'>;
type Filler = Obj['fill'];
export type Coords = { x1: number; y1: number; x2: number; y2: number; r1?: number; r2?: number };

/** A percentage gradient in pixels from the top left of a w × h box. Circles stay round. */
export function pixelGradient(g: Gradient, w: number, h: number): Gradient {
    const [W, H] = [Math.max(w, 1), Math.max(h, 1)];
    const c = g.coords as Coords;
    const x1 = c.x1 * W;
    const y1 = c.y1 * H;
    let coords: Coords;
    if ((g.type as string) === 'radial') {
        const k = Math.max(W, H);
        coords = { x1, y1, x2: c.x2 * W, y2: c.y2 * H, r1: (c.r1 ?? 0) * k, r2: (c.r2 ?? 0) * k };
    } else if (isConic(g)) {
        coords = { x1, y1, x2: x1 + (c.x2 - c.x1), y2: y1 + (c.y2 - c.y1) };
    } else if (w < 1 || h < 1) {
        // a straight line has no box to stretch over: the colors run along it
        const back = c.x2 - c.x1 + (c.y2 - c.y1) < 0;
        const end = { x: w < 1 ? 0 : W, y: w < 1 ? H : 0 };
        coords = back
            ? { x1: end.x, y1: end.y, x2: 0, y2: 0 }
            : { x1: 0, y1: 0, x2: end.x, y2: end.y };
    } else {
        // the same color lines as the stretched gradient: the axis is at a right angle to them
        const [dx, dy] = [c.x2 - c.x1, c.y2 - c.y1];
        const len = dx * dx + dy * dy || 1;
        const [nx, ny] = [dx / W / len, dy / H / len];
        const k = nx * nx + ny * ny || 1;
        coords = { x1, y1, x2: x1 + nx / k, y2: y1 + ny / k };
    }
    const px = new fabric.Gradient({
        type: g.type,
        gradientUnits: 'pixels',
        coords,
        colorStops: g.colorStops.map((s) => ({ ...s })),
    });
    // the same name in SVG: styles written before point at it
    return Object.assign(px, { id: g.id }) as Gradient;
}

export const isPercent = (v: unknown): v is Gradient =>
    v instanceof fabric.Gradient && v.gradientUnits === 'percentage' && !v.gradientTransform;

const fillers = new WeakMap<PaintLayer, Filler>();
export function fillerOf(layer: PaintLayer): Filler {
    if (!fillers.has(layer))
        fillers.set(layer, layer.gradient ? toFabricGradient(layer.gradient) : layer.color);
    return fillers.get(layer)!;
}

export const shown = <T extends PaintLayer>(list: T[]) =>
    list.filter((l) => !l.hidden && l.opacity > 0);

/** Runs `draw` with other paints on the object (no `set`: nothing is marked dirty), then puts its own back. */
export function withPaint<T>(o: Obj, paint: Partial<Obj>, draw: () => T): T {
    const before = Object.fromEntries(
        Object.keys(paint).map((k) => [k, (o as unknown as Record<string, unknown>)[k]]),
    );
    Object.assign(o, paint);
    try {
        return draw();
    } finally {
        Object.assign(o, before);
    }
}

/**
 * A percentage stroke gradient for SVG: as on the canvas, where a uniform stroke's box is as large as it looks, so round
 * gradients stay round on a stretched shape.
 */
export function svgStroke(g: Gradient, o: Obj): Gradient {
    const { x, y } = o.strokeUniform ? o.getObjectScaling() : { x: 1, y: 1 };
    const px = pixelGradient(g, o.width * x, o.height * y);
    if (x !== 1 || y !== 1) px.gradientTransform = [1 / (x || 1), 0, 0, 1 / (y || 1), 0, 0];
    return px;
}
