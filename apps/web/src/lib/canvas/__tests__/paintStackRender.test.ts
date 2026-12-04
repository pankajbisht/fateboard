import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as fabric from 'fabric';
import { CUSTOM_PROPS } from '@/lib/serialization';
import { DEFAULT_GRADIENT, readFill, toFabricGradient, type GradientFill } from '@/lib/fillStyle';
import { stackOf, strokeOverflow, type PaintLayer, type StrokeLayer } from '@/lib/paintStack';
import { colorAt } from '../conicGradient';
import { installPaintStack } from '../paintStackRender';
import { pixelGradient } from '../paintStackShared';

beforeAll(() => installPaintStack());

const conic: GradientFill = { ...DEFAULT_GRADIENT, type: 'conic', angle: 30 };
const layer = (more: Partial<PaintLayer> = {}): PaintLayer => ({
    id: 'a',
    opacity: 1,
    color: '#00ff00',
    gradient: null,
    ...more,
});
const strokeLayer = (more: Partial<StrokeLayer> = {}): StrokeLayer => ({
    ...layer({ id: 's', color: '#0000ff' }),
    width: 12,
    ...more,
});
const rect = (more: Record<string, unknown> = {}) =>
    new fabric.Rect({
        left: 0,
        top: 0,
        originX: 'left',
        originY: 'top',
        width: 100,
        height: 50,
        fill: '#ff0000',
        stroke: '#000000',
        strokeWidth: 4,
        ...more,
    });

/** Records what each fill / stroke call painted with. */
function recorder() {
    const log: string[] = [];
    const saved: number[] = [];
    const ctx = {
        globalAlpha: 1,
        fillStyle: '' as unknown,
        strokeStyle: '' as unknown,
        lineWidth: 1,
        save: () => saved.push(ctx.globalAlpha),
        restore: () => (ctx.globalAlpha = saved.pop() ?? 1),
        fill: () => log.push(`fill ${ctx.fillStyle} ${ctx.globalAlpha}`),
        stroke: () => log.push(`stroke ${ctx.strokeStyle} ${ctx.lineWidth}`),
        setLineDash: vi.fn(),
        scale: vi.fn(),
    };
    return { log, ctx: ctx as unknown as CanvasRenderingContext2D };
}

describe('extra paints on the canvas', () => {
    it('paints fills over the fill and strokes behind the stroke, the first of each list on top', () => {
        const { log, ctx } = recorder();
        const paintStack = {
            fills: [layer({ opacity: 0.5 }), layer({ id: 'b', color: '#ffffff' })],
            strokes: [strokeLayer(), strokeLayer({ id: 't', color: '#ff00ff', width: 20 })],
            inner: null,
        };
        rect({ paintStack })._renderPaintInOrder(ctx);
        expect(log).toEqual([
            'fill #ff0000 1',
            'fill #ffffff 1',
            'fill #00ff00 0.5',
            'stroke #ff00ff 20',
            'stroke #0000ff 12',
            'stroke #000000 4',
        ]);
    });

    it('leaves hidden layers out and puts the own paint back', () => {
        const { log, ctx } = recorder();
        const o = rect({
            paintStack: { fills: [layer({ hidden: true })], strokes: [strokeLayer()], inner: null },
        });
        o._renderPaintInOrder(ctx);
        expect(log).toEqual(['fill #ff0000 1', 'stroke #0000ff 12', 'stroke #000000 4']);
        expect([o.fill, o.stroke, o.strokeWidth]).toEqual(['#ff0000', '#000000', 4]);
    });

    it('a plain object draws exactly as before', () => {
        const { log, ctx } = recorder();
        const o = rect();
        o._renderPaintInOrder(ctx);
        expect(log).toEqual(['fill #ff0000 1', 'stroke #000000 4']);
        expect(o.needsItsOwnCache()).toBe(false);
    });

    it('caches the whole object, with room for the widest stroke', () => {
        const strokes = [strokeLayer({ width: 24 })];
        const o = rect({ paintStack: { fills: [], strokes, inner: null } });
        expect(o.needsItsOwnCache()).toBe(true);
        expect(strokeOverflow(o)).toBe(20);
        const plain = rect()._getCacheCanvasDimensions();
        expect(o._getCacheCanvasDimensions().width - plain.width).toBe(20);
        expect(o.willDrawShadow()).toBe(true); // a cached group would cut the stroke off
    });
});

describe('save and load', () => {
    it('keeps extra paints and conic gradients on fill and stroke', async () => {
        const paintStack = {
            fills: [layer({ gradient: conic })],
            strokes: [strokeLayer()],
            inner: { color: '#000000', opacity: 0.4, blur: 8, offsetX: 1, offsetY: 2 },
        };
        const o = rect({
            fill: toFabricGradient(conic),
            stroke: toFabricGradient(conic),
            paintStack,
        });
        const json = JSON.parse(JSON.stringify(o.toObject([...CUSTOM_PROPS] as never)));
        const [back] = await fabric.util.enlivenObjects<fabric.FabricObject>([json]);
        expect(stackOf(back!)).toEqual(paintStack);
        expect(readFill(back).gradient).toMatchObject({
            type: 'conic',
            center: { x: 0.5, y: 0.5 },
        });
        expect(readFill(back).gradient!.angle).toBeCloseTo(30);
        expect(readFill(back, 'stroke').kind).toBe('conic');
    });
});

describe('gradients', () => {
    it('draws a conic gradient with createConicGradient', () => {
        const addColorStop = vi.fn();
        const createConicGradient = vi.fn(() => ({ addColorStop }));
        toFabricGradient(conic).toLive({
            createConicGradient,
        } as unknown as CanvasRenderingContext2D);
        const [angle, x, y] = createConicGradient.mock.calls[0] as unknown as number[];
        expect(angle).toBeCloseTo(Math.PI / 6);
        expect([x, y]).toEqual([0.5, 0.5]);
        expect(addColorStop).toHaveBeenCalledTimes(2);
    });

    it('turns a stretched linear gradient into pixels with the same color lines', () => {
        const g = toFabricGradient({ ...DEFAULT_GRADIENT, angle: 45 }) as fabric.Gradient<'linear'>;
        const px = pixelGradient(g, 200, 50).coords as Record<string, number>;
        const c = g.coords as Record<string, number>;
        const along = (k: Record<string, number>, x: number, y: number) => {
            const [dx, dy] = [k.x2! - k.x1!, k.y2! - k.y1!];
            return ((x - k.x1!) * dx + (y - k.y1!) * dy) / (dx * dx + dy * dy);
        };
        for (const [x, y] of [
            [0, 0],
            [0.3, 0.8],
            [1, 0.2],
        ] as const)
            expect(along(px, x * 200, y * 50)).toBeCloseTo(along(c, x, y));
    });

    it('runs along a straight line, which has no box to stretch over', () => {
        const g = toFabricGradient(DEFAULT_GRADIENT) as fabric.Gradient<'linear'>; // 90°: top to bottom
        expect(pixelGradient(g, 240, 0).coords).toMatchObject({ x1: 0, y1: 0, x2: 240, y2: 0 });
        expect(pixelGradient(g, 0, 80).coords).toMatchObject({ x1: 0, y1: 0, x2: 0, y2: 80 });
    });

    it('mixes the stops', () => {
        const stops = [
            { offset: 0, color: '#000000' },
            { offset: 1, color: '#ffffff' },
        ];
        expect(new fabric.Color(colorAt(stops, 0.5)).getSource()[0]).toBeCloseTo(127.5, 0);
        expect(colorAt(stops, 0)).toBe('#000000');
    });
});

describe('SVG', () => {
    it('writes one shape per paint in one group with the opacity, and the inner shadow as a filter', () => {
        const svg = rect({
            opacity: 0.5,
            paintStack: {
                fills: [layer({ gradient: conic })],
                strokes: [strokeLayer()],
                inner: { color: '#000000', opacity: 0.4, blur: 8, offsetX: 1, offsetY: 2 },
            },
        }).toSVG();
        expect(svg.match(/<rect /g)).toHaveLength(4); // fill, extra fill, extra stroke, stroke
        expect(svg.match(/opacity: 0\.5/g)).toHaveLength(1);
        expect(svg).toContain('<pattern id="SVGID_');
        expect(svg).toContain('operator="out"');
        expect(
            new DOMParser()
                .parseFromString(`<svg>${svg}</svg>`, 'text/xml')
                .querySelector('parsererror'),
        ).toBeNull();
    });

    it('points a gradient stroke at a gradient that is in the file', () => {
        for (const type of ['linear', 'radial', 'conic'] as const) {
            const svg = rect({ stroke: toFabricGradient({ ...DEFAULT_GRADIENT, type }) }).toSVG();
            const id = /stroke: url\(#(SVGID_\d+)\)/.exec(svg)?.[1];
            expect(svg).toContain(`id="${id}"`);
            expect(svg).toContain('userSpaceOnUse');
        }
    });

    it('works for text', () => {
        const t = new fabric.FabricText('Hi', {
            fill: '#ff0000',
            paintStack: { fills: [layer()], strokes: [strokeLayer()], inner: null },
        } as object);
        expect(t.toSVG().match(/<text /g)).toHaveLength(3);
    });
});
