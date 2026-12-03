/**
 * The paints an object has besides its own fill, stroke and drop shadow (Figma's extra fills and strokes, Illustrator's
 * Appearance panel): more fills over the fill, more strokes behind the stroke, an inner shadow. Saved on the object as
 * `paintStack` (CUSTOM_PROPS), plain data that is replaced, never changed in place, so copies can share it.
 * Drawing: lib/canvas/paintStackRender. Pure.
 */
import type { FabricObject } from 'fabric';
import { DEFAULT_GRADIENT, type GradientFill, type ShadowStyle } from './fillStyle';

export interface PaintLayer {
    id: string;
    hidden?: boolean;
    /** 0 … 1 */
    opacity: number;
    color: string;
    /** null = the plain `color` */
    gradient: GradientFill | null;
}
export interface StrokeLayer extends PaintLayer {
    width: number;
}
/** Both lists: the first one is on top. */
export interface PaintStack {
    fills: PaintLayer[];
    strokes: StrokeLayer[];
    inner: ShadowStyle | null;
}

export const MAX_PAINTS = 8;
export const MAX_STROKE_LAYER = 200;
export const EMPTY_STACK: PaintStack = { fills: [], strokes: [], inner: null };
export const DEFAULT_INNER_SHADOW: ShadowStyle = {
    color: '#000000',
    opacity: 0.35,
    blur: 12,
    offsetX: 0,
    offsetY: 4,
};

type Loose = Record<string, unknown>;
const rec = (v: unknown): Loose | null => (v && typeof v === 'object' ? (v as Loose) : null);
const num = (v: unknown, fallback: number, min: number, max: number) => {
    const x = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, x));
};
const str = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v : fallback);

function cleanGradient(v: unknown): GradientFill | null {
    const g = rec(v);
    if (!g || !Array.isArray(g.stops)) return null;
    const stops = g.stops.flatMap((raw) => {
        const s = rec(raw);
        return s && typeof s.color === 'string'
            ? [{ offset: num(s.offset, 0, 0, 1), color: s.color }]
            : [];
    });
    if (stops.length < 2) return null;
    const center = rec(g.center);
    return {
        type: g.type === 'radial' || g.type === 'conic' ? g.type : 'linear',
        angle: num(g.angle, DEFAULT_GRADIENT.angle, -3600, 3600),
        center: { x: num(center?.x, 0.5, -10, 10), y: num(center?.y, 0.5, -10, 10) },
        radius: num(g.radius, 0.5, 0, 10),
        stops,
    };
}

const cleanLayers = <T extends PaintLayer>(
    v: unknown,
    more: (o: Loose) => Omit<T, keyof PaintLayer>,
) =>
    (Array.isArray(v) ? v : []).slice(0, MAX_PAINTS).flatMap((raw, i) => {
        const o = rec(raw);
        if (!o) return [];
        const layer: PaintLayer = {
            id: str(o.id, `paint-${i}`),
            ...(o.hidden === true ? { hidden: true } : {}),
            opacity: num(o.opacity, 1, 0, 1),
            color: str(o.color, '#000000'),
            gradient: cleanGradient(o.gradient),
        };
        return [{ ...layer, ...more(o) } as T];
    });

/** A stack as read from a file: anything that is not one is left out. Null when it paints nothing. */
export function cleanStack(input: unknown): PaintStack | null {
    const o = rec(input);
    if (!o) return null;
    const fills = cleanLayers<PaintLayer>(o.fills, () => ({}));
    const strokes = cleanLayers<StrokeLayer>(o.strokes, (s) => ({
        width: num(s.width, 4, 0, MAX_STROKE_LAYER),
    }));
    const i = rec(o.inner);
    const inner: ShadowStyle | null = i && {
        color: str(i.color, DEFAULT_INNER_SHADOW.color),
        opacity: num(i.opacity, DEFAULT_INNER_SHADOW.opacity, 0, 1),
        blur: num(i.blur, DEFAULT_INNER_SHADOW.blur, 0, 500),
        offsetX: num(i.offsetX, 0, -1000, 1000),
        offsetY: num(i.offsetY, 0, -1000, 1000),
    };
    return fills.length || strokes.length || inner ? { fills, strokes, inner } : null;
}

const cleaned = new WeakMap<object, PaintStack | null>();

/** The object's extra paints, checked once per stored value; null = none. */
export function stackOf(o: object): PaintStack | null {
    const raw = (o as { paintStack?: unknown }).paintStack;
    if (!raw || typeof raw !== 'object') return null;
    if (!cleaned.has(raw)) cleaned.set(raw, cleanStack(raw));
    return cleaned.get(raw) ?? null;
}

/**
 * How much wider than the object's own stroke its widest extra stroke is (object px, both sides together): the part
 * Fabric's box does not know about.
 */
export function strokeOverflow(o: Pick<FabricObject, 'strokeWidth'>): number {
    const widths = stackOf(o)?.strokes.filter((s) => !s.hidden && s.opacity > 0) ?? [];
    return Math.max(0, ...widths.map((s) => s.width - (o.strokeWidth || 0)));
}

/** What the panel may offer: pictures only take the inner shadow, lines only strokes, groups and brush marks nothing. */
export function stackSupport(o: FabricObject): {
    fills: boolean;
    strokes: boolean;
    inner: boolean;
} {
    const type = (o.type ?? '').toLowerCase();
    const filled = /^(rect|circle|ellipse|triangle|polygon|polyline|path|text|i-?text|textbox)$/;
    const all = filled.test(type);
    return { fills: all, strokes: all || type === 'line', inner: all || type === 'image' };
}

let ids = 0;
export const paintId = () => `p${Date.now().toString(36)}${(++ids).toString(36)}`;
