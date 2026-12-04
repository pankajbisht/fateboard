import { describe, expect, it } from 'vitest';
import * as fabric from 'fabric';
import { applyAutoLayout, autoLayoutOf, orderAsSeen, placeParts } from '../autoLayout';

const box = (left: number, top: number, width: number, height: number, more = {}) =>
    new fabric.Rect({
        ...{ left, top, width, height, strokeWidth: 0, originX: 'left', originY: 'top' },
        ...more,
    } as object);
const group = (parts: fabric.FabricObject[], autoLayout: object) =>
    new fabric.Group(parts, { autoLayout } as object);
const spots = (g: fabric.Group) =>
    g.getObjects().map((o) => {
        const b = o.getBoundingRect();
        return [b.left, b.top, b.width, b.height].map(Math.round);
    });

describe('placeParts', () => {
    const sizes = [
        { w: 10, h: 20 },
        { w: 30, h: 10 },
    ];
    it('lays out a row and a column with gap, padding and alignment', () => {
        const row = placeParts(sizes, { dir: 'row', gap: 5, pad: 8, align: 'center' });
        expect(row).toEqual({
            at: [
                [8, 8],
                [23, 13],
            ],
            size: { w: 61, h: 36 },
        });
        const column = placeParts(sizes, { dir: 'column', gap: 5, pad: 0, align: 'end' });
        expect(column).toEqual({
            at: [
                [20, 0],
                [0, 25],
            ],
            size: { w: 30, h: 35 },
        });
    });
});

describe('applyAutoLayout', () => {
    it('puts parts side by side in the order they are seen, the corner stays', () => {
        const g = group([box(200, 50, 40, 20), box(100, 60, 60, 20)], {
            dir: 'row',
            gap: 10,
            pad: 0,
            align: 'start',
        });
        orderAsSeen(g);
        expect(applyAutoLayout(g)).toBe(true);
        expect(spots(g)).toEqual([
            [100, 50, 60, 20],
            [170, 50, 40, 20],
        ]);
        expect(applyAutoLayout(g)).toBe(false); // nothing left to do: no endless history steps
    });

    it('a part that grows past the middle of the next one stays before it', () => {
        const g = group([box(0, 0, 40, 20), box(50, 0, 40, 20)], { dir: 'row', gap: 10, pad: 0 });
        g.item(0).set({ width: 400 });
        applyAutoLayout(g);
        const [first, second] = spots(g);
        expect(second![0]! - first![0]!).toBe(410);
    });

    it('fits the background around the parts', () => {
        const frame = box(0, 0, 300, 300, { layoutFrame: true });
        const g = group([frame, box(50, 50, 40, 20), box(120, 50, 40, 20)], {
            dir: 'row',
            gap: 10,
            pad: 12,
            align: 'center',
        });
        applyAutoLayout(g);
        expect(spots(g)).toEqual([
            [0, 0, 114, 44],
            [12, 12, 40, 20],
            [62, 12, 40, 20],
        ]);
    });

    it('a part that grew pushes the next one', () => {
        const g = group([box(0, 0, 40, 20), box(50, 0, 40, 20)], { dir: 'row', gap: 10, pad: 0 });
        applyAutoLayout(g);
        g.item(0).set({ width: 100 });
        applyAutoLayout(g);
        const [a, b] = spots(g);
        expect(b![0]! - (a![0]! + a![2]!)).toBe(10);
    });

    it('checks settings from a file and leaves other groups alone', () => {
        expect(autoLayoutOf({ autoLayout: { dir: 'x', gap: -5, align: 1 } })).toEqual({
            dir: 'row',
            gap: 0,
            pad: 16,
            align: 'center',
        });
        expect(applyAutoLayout(new fabric.Group([box(0, 0, 1, 1)]))).toBe(false);
    });
});
