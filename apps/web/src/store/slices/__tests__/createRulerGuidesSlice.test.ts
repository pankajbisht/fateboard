import { describe, expect, it, vi } from 'vitest';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { normalizeRulerGuides } from '@/lib/document/rulerGuides';
import { createRulerGuidesSlice } from '../createRulerGuidesSlice';

const setup = () => {
    const saveState = vi.fn();
    const h = createHarness([createRulerGuidesSlice as never], { canvas: null, saveState });
    const canvas = createFakeCanvas() as ReturnType<typeof createFakeCanvas> & {
        rulerGuides?: unknown;
    };
    h.set({ canvas });
    return { h, canvas, saveState };
};

describe('ruler guides slice', () => {
    it('adds, moves and removes guides on the page itself, so it is saved with it', () => {
        const { h, canvas, saveState } = setup();
        h.get().changeRulerGuide('x', null, 120);
        h.get().changeRulerGuide('y', null, 40);
        expect(canvas.rulerGuides).toEqual({ x: [120], y: [40] });
        h.get().changeRulerGuide('x', 0, 150);
        h.get().changeRulerGuide('y', 0, null);
        expect(h.get().rulerGuides).toEqual({ x: [150], y: [] });
        expect(saveState).toHaveBeenCalledWith(true);
    });

    it('follows the page: an undo or page load that sets the canvas prop, and a cleared board', () => {
        const { h, canvas } = setup();
        canvas.rulerGuides = { x: [5, 'no', Infinity], y: null }; // a damaged file
        expect(h.get().rulerGuides).toEqual({ x: [5], y: [] });
        canvas.fire('canvas:cleared');
        expect(h.get().rulerGuides).toEqual({ x: [], y: [] });
    });

    it('a drag from the ruler: dropped back on it adds nothing, on the page adds one; Escape keeps the old place', () => {
        const { h, saveState } = setup();
        h.get().startRulerGuideDrag('x', null);
        h.get().endRulerGuideDrag();
        expect(saveState).not.toHaveBeenCalled();
        h.get().startRulerGuideDrag('x', null);
        h.get().moveRulerGuideDrag(80);
        h.get().endRulerGuideDrag();
        expect(h.get().rulerGuides.x).toEqual([80]);
        h.get().startRulerGuideDrag('x', 0);
        h.get().moveRulerGuideDrag(300);
        h.get().endRulerGuideDrag(false);
        expect(h.get().rulerGuides.x).toEqual([80]);
        h.get().startRulerGuideDrag('x', 0);
        h.get().moveRulerGuideDrag(null); // over the ruler
        h.get().endRulerGuideDrag();
        expect(h.get().rulerGuides.x).toEqual([]);
    });

    it('a file with too many guides is cut', () => {
        expect(normalizeRulerGuides({ x: Array(500).fill(1) }).x).toHaveLength(100);
    });
});
