/**
 * Conic (angular) gradients for Fabric, which only knows linear and radial ones. A conic gradient is a normal
 * `fabric.Gradient` of type `conic`, so every copy, save and load of a gradient keeps working: (x1, y1) is the center,
 * (x1, y1) → (x2, y2) the direction the sweep starts in. `installConicGradient` teaches Fabric to draw it (canvas
 * `createConicGradient`), to write it as SVG (a pattern of thin wedges: SVG has no conic gradient) and to load it.
 */
import { Color, Gradient, classRegistry, type FabricObject } from 'fabric';

type Stop = { offset: number; color: string };
type Coords = { x1: number; y1: number; x2: number; y2: number };
/** Fabric's types only know linear and radial: a conic one is typed as linear (it has the same coordinates). */
type AnyGradient = Gradient<'linear'>;

const INSTALLED = '__fbConic';
/** One wedge every 2°: the steps are not visible, the file stays small. */
const WEDGES = 180;

export const isConic = (v: unknown): boolean =>
    !!v && typeof v === 'object' && (v as { type?: unknown }).type === 'conic';

/** A conic gradient in percentage units; `angle` (radians) is where the first color starts. */
export function conicGradient(
    center: { x: number; y: number },
    angle: number,
    colorStops: Stop[],
): AnyGradient {
    return new Gradient({
        type: 'conic' as 'linear',
        gradientUnits: 'percentage',
        coords: {
            x1: center.x,
            y1: center.y,
            x2: center.x + Math.cos(angle),
            y2: center.y + Math.sin(angle),
        },
        colorStops,
    });
}

const startAngle = (c: Coords) => Math.atan2(c.y2 - c.y1, c.x2 - c.x1);

/** The color at `t` (0 … 1) of sorted stops. */
export function colorAt(stops: Stop[], t: number): string {
    const after = stops.findIndex((s) => s.offset >= t);
    if (after === 0) return stops[0]!.color;
    if (after < 0) return stops[stops.length - 1]?.color ?? '#000000';
    const a = stops[after - 1]!;
    const b = stops[after]!;
    const k = (t - a.offset) / (b.offset - a.offset || 1);
    const [from, to] = [new Color(a.color).getSource(), new Color(b.color).getSource()];
    const mix = (i: 0 | 1 | 2 | 3) => from[i] + (to[i] - from[i]) * k;
    return new Color([mix(0), mix(1), mix(2), mix(3)]).toRgba();
}

const n = (v: number) => Math.round(v * 1e4) / 1e4;

/** The wedges as a `<pattern>` with the id Fabric's styles point at (`SVGID_…`). */
function conicSvg(g: AnyGradient, o: FabricObject): string {
    const c = g.coords as Coords;
    const percent = g.gradientUnits === 'percentage';
    // the tile is three boxes wide, so a stroke outside the box is painted too and nothing repeats into view
    // (a stroke's gradient may be scaled, see `svgStroke`)
    const [kx, , , ky] = g.gradientTransform ?? [1, 0, 0, 1, 0, 0];
    const [w, h] = percent ? [1, 1] : [Math.max(o.width / kx, 1), Math.max(o.height / ky, 1)];
    const margin = percent ? 1 : Math.max(w, h) + (o.strokeWidth || 0);
    const radius = 2 * (w + h + 2 * margin);
    const stops = [...(g.colorStops as Stop[])].sort((a, b) => a.offset - b.offset);
    const start = startAngle(c);
    const step = (2 * Math.PI) / WEDGES;
    const at = (a: number) => `${n(c.x1 + Math.cos(a) * radius)} ${n(c.y1 + Math.sin(a) * radius)}`;
    const wedges = Array.from({ length: WEDGES }, (_, i) => {
        const from = start + i * step;
        // each wedge reaches under the next one: no hairline gaps between them
        const to = from + step * (i === WEDGES - 1 ? 1 : 1.6);
        return `<path d="M${n(c.x1)} ${n(c.y1)}L${at(from)}L${at(to)}Z" fill="${colorAt(stops, (i + 0.5) / WEDGES)}"/>`;
    }).join('');
    const pathOffset = (o as FabricObject & { pathOffset?: { x: number; y: number } }).pathOffset;
    const onPath = !percent && o.type?.toLowerCase() === 'path' && pathOffset;
    const shift = percent
        ? [g.offsetX, g.offsetY] // patternTransform is in user space, whatever the units
        : [
              g.offsetX - o.width / 2 + (onPath ? onPath.x : 0),
              g.offsetY - o.height / 2 + (onPath ? onPath.y : 0),
          ];
    const units = percent ? 'objectBoundingBox' : 'userSpaceOnUse';
    const box = `x="${n(-margin)}" y="${n(-margin)}" width="${n(w + 2 * margin)}" height="${n(h + 2 * margin)}"`;
    const tile = `${n(-margin)} ${n(-margin)} ${n(w + 2 * margin)} ${n(h + 2 * margin)}`;
    // a viewBox maps the tile's own coordinates onto it (`patternContentUnits` would ignore a moved tile origin)
    return (
        `<pattern id="SVGID_${g.id}" patternUnits="${units}" ${box} viewBox="${tile}" preserveAspectRatio="none" ` +
        `patternTransform="translate(${n(shift[0]!)} ${n(shift[1]!)}) scale(${n(kx)} ${n(ky)})">${wedges}</pattern>\n`
    );
}

/** Patch Fabric once. Idempotent. */
export function installConicGradient(): void {
    const proto = Gradient.prototype as unknown as Record<string, unknown> & {
        toLive: (ctx: CanvasRenderingContext2D) => CanvasGradient;
        toSVG: (o: FabricObject, options?: { additionalTransform?: string }) => string;
    };
    if (proto[INSTALLED]) return;
    proto[INSTALLED] = true;
    classRegistry.setClass(Gradient, 'conic');

    const toLive = proto.toLive;
    proto.toLive = function (this: AnyGradient, ctx: CanvasRenderingContext2D) {
        if (!isConic(this)) return toLive.call(this, ctx);
        const c = this.coords as Coords;
        const live =
            typeof ctx.createConicGradient === 'function'
                ? ctx.createConicGradient(startAngle(c), c.x1, c.y1)
                : ctx.createLinearGradient(c.x1, c.y1, c.x2, c.y2); // a browser from before 2022
        this.colorStops.forEach(({ offset, color }) => live.addColorStop(offset, color));
        return live;
    };

    const toSVG = proto.toSVG;
    proto.toSVG = function (this: AnyGradient, o: FabricObject, options) {
        return isConic(this) ? conicSvg(this, o) : toSVG.call(this, o, options);
    };
}
