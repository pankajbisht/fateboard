import { describe, expect, it, vi } from 'vitest';
import * as fabric from 'fabric';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { DEFAULT_GRADIENT, readFill } from '@/lib/fillStyle';
import { DEFAULT_INNER_SHADOW, stackOf, type PaintLayer } from '@/lib/paintStack';
import { createPaintStackSlice, type PaintStackSlice } from '../createPaintStackSlice';

const layer: PaintLayer = { id: 'a', opacity: 0.5, color: '#00ff00', gradient: null };

function setup(...objects: fabric.FabricObject[]) {
    const canvas = createFakeCanvas() as unknown as fabric.Canvas;
    const saveState = vi.fn();
    const h = createHarness<PaintStackSlice & { strokeWidth?: number }>(
        [createPaintStackSlice as never],
        { canvas, saveState },
    );
    canvas.add(...objects);
    if (objects[0]) canvas.setActiveObject(objects[0]);
    return { h, saveState };
}
const rect = () => new fabric.Rect({ width: 100, height: 50, fill: '#ff0000' });

describe('paint stack slice', () => {
    it('does nothing without a selection', () => {
        const { h, saveState } = setup();
        expect(h.get().setExtraFills([layer])).toBe(false);
        expect(saveState).not.toHaveBeenCalled();
    });

    it('keeps the other paints when one list changes, one undo step each, none for a preview', () => {
        const o = rect();
        const { h, saveState } = setup(o);
        h.get().setExtraFills([layer]);
        h.get().setExtraStrokes([{ ...layer, width: 10 }]);
        h.get().setInnerShadow(DEFAULT_INNER_SHADOW);
        expect(saveState).toHaveBeenCalledTimes(3);
        h.get().setExtraFills([{ ...layer, opacity: 0.2 }], { history: false });
        expect(saveState).toHaveBeenCalledTimes(3);
        expect(stackOf(o)).toMatchObject({
            fills: [{ opacity: 0.2 }],
            strokes: [{ width: 10 }],
            inner: DEFAULT_INNER_SHADOW,
        });
    });

    it('leaves nothing behind when the last paint goes', () => {
        const o = rect();
        const { h } = setup(o);
        h.get().setInnerShadow(DEFAULT_INNER_SHADOW);
        h.get().setInnerShadow(null);
        expect((o as unknown as { paintStack: unknown }).paintStack).toBeNull();
    });

    it('paints a group through its parts', () => {
        const parts = [rect(), rect()];
        const { h } = setup(new fabric.Group(parts));
        h.get().setExtraFills([layer]);
        expect(parts.every((p) => stackOf(p)?.fills.length === 1)).toBe(true);
    });

    it('gives an object without a stroke one to paint the gradient on', () => {
        const o = rect();
        o.set({ stroke: null, strokeWidth: 0 });
        const { h } = setup(o);
        h.get().applyGradientStroke({ ...DEFAULT_GRADIENT, type: 'conic' });
        expect(readFill(o, 'stroke').kind).toBe('conic');
        expect(o.strokeWidth).toBeGreaterThan(0);
    });
});
