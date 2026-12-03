import { describe, expect, it } from 'vitest';
import * as fabric from 'fabric';
import { MAX_PAINTS, cleanStack, stackOf, stackSupport } from '../paintStack';

describe('cleanStack (what a project file may hold)', () => {
    it('is null for nothing to paint', () => {
        for (const v of [null, 3, 'x', [], {}, { fills: [], strokes: [], inner: null }])
            expect(cleanStack(v)).toBeNull();
    });

    it('repairs values and drops what is no layer', () => {
        const s = cleanStack({
            fills: [null, { color: 5, opacity: 9, gradient: { stops: [{ offset: 0 }] } }],
            strokes: [{ id: 's', color: '#fff', width: -4, opacity: NaN }],
            inner: { blur: 'much' },
        })!;
        expect(s.fills).toEqual([{ id: 'paint-1', opacity: 1, color: '#000000', gradient: null }]);
        expect(s.strokes[0]).toMatchObject({ width: 0, opacity: 1 });
        expect(s.inner!.blur).toBeGreaterThan(0);
    });

    it('limits the number of layers', () => {
        const fills = Array.from({ length: 50 }, () => ({ color: '#fff' }));
        expect(cleanStack({ fills })!.fills).toHaveLength(MAX_PAINTS);
    });
});

describe('stackOf', () => {
    it('checks a stored value once and gives the same layers again', () => {
        const o = { paintStack: { fills: [{ id: 'a', color: '#fff' }] } };
        expect(stackOf(o)).toBe(stackOf(o));
        expect(stackOf({})).toBeNull();
    });
});

describe('stackSupport', () => {
    it('offers what the object can draw', () => {
        expect(stackSupport(new fabric.Rect())).toEqual({
            fills: true,
            strokes: true,
            inner: true,
        });
        expect(stackSupport(new fabric.Line([0, 0, 1, 1]))).toEqual({
            fills: false,
            strokes: true,
            inner: false,
        });
        expect(stackSupport(new fabric.Group([])).fills).toBe(false);
        expect(stackSupport(new fabric.IText('a')).inner).toBe(true);
    });
});
