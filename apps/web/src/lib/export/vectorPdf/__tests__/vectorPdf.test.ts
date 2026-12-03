import { beforeAll, describe, expect, it } from 'vitest';
import * as fabric from 'fabric';
import { installPaintStack } from '@/lib/canvas/paintStackRender';
import { isoContour } from '../isoContour';
import type { Glyphs } from '../glyphs';
import { apply, IDENTITY, invert, times, type M } from '../matrix';
import { PdfContext } from '../pdfContext';
import { writeDrawnPdf } from '../pdfDoc';
import { PdfGradient } from '../pdfPaint';
import { drawsAsVector } from '../vectorPage';

beforeAll(() => installPaintStack());

/** Every run is one square letter, half an em wide and high. */
const square: Glyphs = (font, text) => ({
    em: Number(/(\d+)px/.exec(font)![1]),
    width: text.length * 0.5,
    glyphs: [
        {
            x: 0,
            outline: [
                [
                    [0, 0],
                    [0.5, 0],
                    [0.5, -0.5],
                ],
            ],
        },
    ],
});
const context = (m: M = IDENTITY) => new PdfContext(m, square, { dpi: 300, quality: 0.9 });
const content = (pdf: PdfContext) => pdf.result().content.replace(/\s+/g, ' ');

describe('isoContour', () => {
    it('runs where the coverage is half, between the pixels', () => {
        // one column fully covered, the next one a quarter: the edge is a third of the way between full and quarter …
        const alpha = [0, 255, 64, 0, 0, 255, 64, 0, 0, 255, 64, 0];
        const [loop, ...more] = isoContour(alpha, 4, 3);
        expect(more).toEqual([]);
        const xs = loop!.map(([x]) => x);
        expect(Math.min(...xs)).toBeCloseTo(1); // … and half way between empty and full
        expect(Math.max(...xs)).toBeCloseTo(1.5 + 127.5 / 191);
    });

    it('keeps holes as loops of their own', () => {
        const ring = [255, 255, 255, 255, 0, 255, 255, 255, 255];
        expect(isoContour(ring, 3, 3)).toHaveLength(2);
        expect(isoContour([0, 0, 0, 0], 2, 2)).toEqual([]);
    });
});

describe('matrix', () => {
    it('goes there and back', () => {
        const m = times([2, 0, 0, -3, 10, 20], [0.8, 0.6, -0.6, 0.8, 5, 5]);
        const [x, y] = apply(invert(m)!, ...apply(m, 7, 9));
        expect([x, y].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([7, 9]);
        expect(invert([0, 0, 0, 0, 1, 1])).toBeNull();
    });
});

describe('PdfContext', () => {
    it('writes a filled rectangle of a Fabric object in page points, y up', () => {
        const pdf = context([0.75, 0, 0, -0.75, 0, 75]);
        const o = new fabric.Rect({
            ...{ left: 0, top: 0, width: 40, height: 20, originX: 'left', originY: 'top' },
            ...{ fill: '#ff0000', strokeWidth: 0, objectCaching: false },
        });
        o.render(pdf as unknown as CanvasRenderingContext2D);
        expect(content(pdf)).toContain('1 0 0 rg 0 75 m 30 75 l 30 60 l 0 60 l');
    });

    it('keeps the stroke width of the matrix in effect when it is drawn', () => {
        const pdf = context();
        pdf.scale(2, 1);
        pdf.beginPath();
        pdf.moveTo(5, 5);
        pdf.lineTo(10, 5);
        pdf.lineWidth = 3;
        pdf.setLineDash([4, 2]);
        pdf.stroke();
        expect(content(pdf)).toContain(
            '2.000000 0.000000 0.000000 1.000000 0.000000 0.000000 cm 3 w',
        );
        expect(content(pdf)).toContain('[4 2] 0 d 5 5 m 10 5 l S');
    });

    it('draws a full circle as four curves', () => {
        const pdf = context();
        pdf.beginPath();
        pdf.arc(0, 0, 10, 0, 2 * Math.PI);
        pdf.fill();
        expect(content(pdf).match(/ c /g)).toHaveLength(4);
    });

    it('restore closes what clip opened', () => {
        const pdf = context();
        pdf.save();
        pdf.rect(0, 0, 5, 5);
        pdf.clip();
        pdf.restore();
        const ops = content(pdf);
        expect(ops.match(/\bq\b/g)!.length).toBe(ops.match(/\bQ\b/g)!.length);
    });

    it('opacity of a group is one step, and reused', () => {
        const pdf = context();
        pdf.group(0.5, [0, 0, 10, 10], () => pdf.fillRect(0, 0, 5, 5));
        pdf.group(0.5, [0, 0, 10, 10], () => pdf.fillRect(0, 0, 5, 5));
        const { names } = pdf.result();
        expect([...names.keys()].filter((k) => k.startsWith('G'))).toHaveLength(1);
        expect([...names.keys()].filter((k) => k.startsWith('X'))).toHaveLength(2);
    });

    it('letters are outlines; spaced ones are one searchable word', () => {
        const pdf = context();
        pdf.font = 'bold 20px Arial';
        pdf.fillText('A', 0, 0);
        pdf.fillText('B', 12, 0); // 10 wide, then a little room
        pdf.fillText('C', 200, 0); // far away: another word
        const ops = content(pdf);
        expect(ops.match(/f\*/g)).toHaveLength(3);
        expect(ops).toContain('<4142> Tj');
        expect(ops).toContain('<43> Tj');
    });
});

describe('gradients', () => {
    it('fills up to both ends and stitches several colors', () => {
        const g = new PdfGradient([0, 0, 1, 0]);
        g.addColorStop(0.2, '#ff0000');
        g.addColorStop(0.6, '#00ff00');
        const dict = g.dict([100, 0, 0, 100, 5, 5]);
        expect(dict).toContain('/ShadingType 2');
        expect(dict).toContain('/Bounds [0.2 0.6]');
        expect(dict).toContain('/Matrix [100 0 0 100 5 5]');
    });
});

describe('drawsAsVector', () => {
    const rect = (more = {}) => new fabric.Rect({ width: 10, height: 10, ...more } as object);
    const gradient = (type: string, color = '#fff') =>
        new fabric.Gradient({
            type: type as 'linear',
            colorStops: [
                { offset: 0, color },
                { offset: 1, color: '#000' },
            ],
        });

    it('shapes, texts and plain gradients are drawn', () => {
        expect(drawsAsVector(rect())).toBe(true);
        expect(drawsAsVector(rect({ fill: gradient('radial') }))).toBe(true);
        expect(drawsAsVector(new fabric.IText('a'))).toBe(true);
        expect(drawsAsVector(new fabric.Group([rect()]))).toBe(true);
    });

    it('what PDF cannot show the same way becomes a picture', () => {
        const inner = { color: '#000', opacity: 1, blur: 1, offsetX: 0, offsetY: 0 };
        const pictures = [
            rect({ shadow: new fabric.Shadow({ color: '#000', blur: 4 }) }),
            rect({ clipPath: rect() }),
            rect({ layerBlur: 3 }),
            rect({ fill: gradient('conic') }),
            rect({ fill: gradient('linear', 'rgba(0,0,0,0.5)') }),
            rect({ globalCompositeOperation: 'multiply' }),
            rect({ paintStack: { fills: [], strokes: [], inner } }),
            new fabric.IText('a', { fill: gradient('linear') }),
            Object.assign(new fabric.FabricObject(), { type: 'StampStroke' }),
        ];
        expect(pictures.filter(drawsAsVector)).toEqual([]);
    });
});

describe('writeDrawnPdf', () => {
    it('writes offsets that point at the objects', async () => {
        const pdf = context();
        pdf.group(0.5, [0, 0, 10, 10], () => pdf.fillRect(0, 0, 5, 5));
        const page = { ...pdf.result(), pageWidth: 100, pageHeight: 50 };
        const bytes = await writeDrawnPdf([page, page], 'Test');
        const text = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
        expect(text).toContain('/Count 2');
        const table = text.slice(text.lastIndexOf('xref\n0 ')).split('\n');
        const offsets = table.filter((l) => l.endsWith(' 00000 n ')).map((l) => parseInt(l, 10));
        expect(offsets.length).toBeGreaterThan(6);
        offsets.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
        await expect(writeDrawnPdf([], 'x')).rejects.toThrow();
    });
});
