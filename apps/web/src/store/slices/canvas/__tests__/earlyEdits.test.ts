import { Rect, StaticCanvas } from 'fabric';
import { describe, expect, it, vi } from 'vitest';
import { CUSTOM_PROPS } from '@/lib/serialization';
import { captureEarlyEdits, restoreEarlyEdits } from '../earlyEdits';

describe('drawing made during the startup read (BUG-187)', () => {
    it('is captured, then put back on top of the opened project', async () => {
        // no render on add / remove: the 2D context is a mock in unit tests
        const canvas = new StaticCanvas(undefined, {
            width: 100,
            height: 100,
            renderOnAddRemove: false,
        });
        canvas.requestRenderAll = vi.fn(); // asserted below; never a real (mocked-context) render
        canvas.add(new Rect({ left: 1, top: 2, width: 3, height: 4, fill: 'red' }));
        const early = captureEarlyEdits(canvas as never, CUSTOM_PROPS);
        expect(early).toHaveLength(1);
        canvas.remove(...canvas.getObjects()); // the saved project replaces the canvas…
        canvas.add(new Rect({ width: 10, height: 10, fill: 'blue' }));
        expect(await restoreEarlyEdits(canvas as never, early)).toBe(true);
        expect(canvas.getObjects().map((o) => o.fill)).toEqual(['blue', 'red']);
        expect(canvas.requestRenderAll).toHaveBeenCalled();
        expect(await restoreEarlyEdits(canvas as never, [])).toBe(false);
        canvas.dispose();
    });
});
