import { FabricImage, Rect } from 'fabric';
import { describe, expect, it, vi } from 'vitest';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { createCropSlice } from '../createCropSlice';

const setup = () => {
    const el = document.createElement('canvas');
    el.width = 400;
    el.height = 200;
    const image = new FabricImage(el, { left: 0, top: 0, originX: 'left', originY: 'top' });
    const canvas = createFakeCanvas();
    canvas.add(image);
    image.canvas = canvas as never;
    canvas.setActiveObject(image);
    const history = { pauseHistory: vi.fn(), resumeHistory: vi.fn(), saveState: vi.fn() };
    const h = createHarness([createCropSlice as never], {
        canvas,
        activeTool: 'select',
        ...history,
    });
    return { h, image, canvas, history };
};

describe('crop slice', () => {
    it('crops with one undo step and gives the picture its own handles back', () => {
        const { h, image, history } = setup();
        const handles = image.controls;
        expect(h.get().startImageCrop()).toBe(true);
        expect(h.get().croppingImage).toBe(true);
        expect(image.controls).not.toBe(handles);
        expect(h.get().startImageCrop()).toBe(false); // already cropping

        // an edit still waiting is recorded before the history pauses
        expect(history.saveState).toHaveBeenCalledTimes(1);
        expect(history.saveState.mock.invocationCallOrder[0]).toBeLessThan(
            history.pauseHistory.mock.invocationCallOrder[0]!,
        );
        h.get().setImageCropRatio(1);
        h.get().endImageCrop();
        expect([image.cropX, image.width, image.height]).toEqual([100, 200, 200]);
        expect(image.controls).toBe(handles);
        expect(history.saveState).toHaveBeenCalledTimes(2);
        expect(history.resumeHistory).toHaveBeenCalledTimes(1);
    });

    it('Cancel puts the picture back and records nothing', () => {
        const { h, image, history } = setup();
        h.get().startImageCrop();
        h.get().setImageCropRatio(1);
        h.get().endImageCrop(false);
        expect([image.cropX, image.width, image.left]).toEqual([0, 400, 0]);
        expect(history.saveState).toHaveBeenCalledTimes(1); // only the flush at the start
        expect(history.resumeHistory).toHaveBeenCalledTimes(1);
    });

    it('does nothing for other objects or without a canvas', () => {
        const { h, canvas } = setup();
        canvas.setActiveObject(new Rect());
        expect(h.get().startImageCrop()).toBe(false);
        h.set({ canvas: null });
        expect(h.get().startImageCrop()).toBe(false);
        expect(() => h.get().endImageCrop()).not.toThrow();
    });
});
