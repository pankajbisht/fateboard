import { describe, expect, it, vi } from 'vitest';
import { createHarness } from '@/test/sliceHarness';
import { createCameraSlice } from '../createCameraSlice';

describe('camera slice (F4 8b)', () => {
    it('mirrors the page prop, writes it as one undo step, resets on a cleared canvas', () => {
        const listeners: Record<string, () => void> = {};
        const canvas = {
            on: (name: string, fn: () => void) => {
                listeners[name] = fn;
                return () => delete listeners[name];
            },
        } as Record<string, unknown>;
        const saveState = vi.fn();
        const h = createHarness([createCameraSlice as never], { saveState });
        h.set({ canvas });
        h.get().setCameraMove({ kind: 'zoom-in', amount: 0.4 });
        expect(canvas.cameraMove).toEqual({ kind: 'zoom-in', amount: 0.4, shake: 0 });
        expect(h.get().cameraMove.kind).toBe('zoom-in');
        expect(saveState).toHaveBeenCalledTimes(1);
        canvas.cameraMove = { kind: 'nonsense' }; // a page load writes the saved value
        expect(h.get().cameraMove.kind).toBe('none');
        canvas.cameraMove = { kind: 'pan-up' };
        listeners['canvas:cleared']();
        expect(h.get().cameraMove.kind).toBe('none');
    });
});
