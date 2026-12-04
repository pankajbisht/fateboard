import { Rect, type FabricObject } from 'fabric';
import { describe, expect, it, vi } from 'vitest';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { createObjectStyleSlice } from '../createObjectStyleSlice';

const setup = (objects: FabricObject[]) => {
    const canvas = createFakeCanvas(objects);
    let picked: FabricObject[] = [];
    canvas.getActiveObjects = () => picked;
    canvas.setActiveObject = (o: FabricObject & { getObjects?: () => FabricObject[] }) => {
        picked = o.getObjects?.() ?? [o];
    };
    const saveState = vi.fn((_immediate?: boolean) => undefined);
    const h = createHarness([createObjectStyleSlice as never], { canvas, saveState });
    return { h, saveState, pick: (...o: FabricObject[]) => (picked = o), picked: () => picked };
};

describe('object style slice', () => {
    it('pastes the copied look on every unlocked object in one undo step', () => {
        const [a, b, locked] = [new Rect({ fill: 'red' }), new Rect(), new Rect({ fill: 'blue' })];
        Object.assign(locked, { _locked: true });
        const { h, saveState, pick } = setup([a, b, locked]);
        expect(h.get().pasteObjectStyle()).toBe(false); // nothing copied yet
        pick(a);
        expect(h.get().copyObjectStyle()).toBe(true);
        pick(b, locked);
        expect(h.get().pasteObjectStyle()).toBe(true);
        expect([b.fill, locked.fill]).toEqual(['red', 'blue']);
        // the edit still waiting to be recorded becomes its own step first, then the paste
        expect(saveState.mock.calls).toEqual([[true], [true]]);
    });

    it('selects the visible, unlocked objects with the same fill', () => {
        const red = () => new Rect({ fill: '#ff0000' });
        const [a, b, hidden, locked, other] = [red(), red(), red(), red(), new Rect()];
        hidden.visible = false;
        Object.assign(locked, { _locked: true });
        const { h, pick, picked } = setup([a, b, hidden, locked, other]);
        expect(h.get().selectSimilar('fill')).toBe(0);
        pick(a);
        expect(h.get().selectSimilar('fill')).toBe(2);
        expect(picked()).toEqual([a, b]);
    });
});
