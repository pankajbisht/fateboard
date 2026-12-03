import { describe, expect, it, vi } from 'vitest';
import * as fabric from 'fabric';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { createComponentsSlice, type ComponentsSlice } from '../createComponentsSlice';

type Copy = fabric.FabricObject & { componentId?: string; componentPart?: string };

const rect = (left = 0) =>
    new fabric.Rect({ left, top: 0, width: 40, height: 20, strokeWidth: 0, originX: 'left' });

function setup() {
    const group = new fabric.Group([rect(0), rect(90)]);
    const canvas = createFakeCanvas() as unknown as fabric.Canvas;
    const peers = { saveState: vi.fn(), persist: vi.fn(), showToast: vi.fn() };
    const h = createHarness<ComponentsSlice>([createComponentsSlice as never], {
        canvas,
        ...peers,
    });
    canvas.add(group);
    canvas.setActiveObject(group);
    return { h, group: group as fabric.Group & Copy, canvas, ...peers };
}

describe('components slice', () => {
    it('makes the selection the first copy and tags its parts', () => {
        const { h, group, persist } = setup();
        const id = h.get().createComponent();
        expect(h.get().componentDefs).toMatchObject([{ id, name: 'Component 1' }]);
        expect(group.componentId).toBe(id);
        expect((group.getObjects() as Copy[]).every((p) => !!p.componentPart)).toBe(true);
        expect(persist).toHaveBeenCalled();
    });

    it('needs a selection, and a known copy to update, reset or detach', async () => {
        const { h, canvas } = setup();
        expect(await h.get().updateComponent()).toBe(false);
        expect(await h.get().resetInstances()).toBe(false);
        expect(h.get().detachInstances()).toBe(false);
        canvas.discardActiveObject();
        expect(h.get().createComponent()).toBeNull();
    });

    it('detach forgets the component, also in the parts', () => {
        const { h, group } = setup();
        h.get().createComponent();
        expect(h.get().detachInstances()).toBe(true);
        expect(group.componentId).toBeUndefined();
        expect((group.getObjects() as Copy[]).some((p) => p.componentPart)).toBe(false);
    });

    it('renames, removes with Undo, and reads only components from a project', () => {
        const { h, showToast } = setup();
        const id = h.get().createComponent()!;
        h.get().renameComponent(id, '  Button ');
        h.get().renameComponent(id, '   ');
        expect(h.get().componentDefs[0]!.name).toBe('Button');
        h.get().removeComponent(id);
        expect(h.get().componentDefs).toEqual([]);
        showToast.mock.calls[0]![0].onAction();
        expect(h.get().componentDefs[0]!.name).toBe('Button');
        h.get().loadComponents(undefined);
        expect(h.get().componentDefs).toEqual([]);
    });
});

describe('auto layout of the selection', () => {
    const gap = (g: fabric.Group) => {
        g.getObjects().forEach((o) => o.setCoords());
        const [a, b] = g.getObjects().map((o) => o.getBoundingRect());
        return Math.round(b!.left - a!.left - a!.width);
    };

    it('turns on, follows a part that grows, and turns off', () => {
        const { h, group } = setup();
        expect(h.get().setAutoLayout({ gap: 10 })).toBe(true);
        expect(gap(group)).toBe(10);
        group.item(0).set({ width: 200 });
        h.get().syncAutoLayout();
        expect(gap(group)).toBe(10);
        h.get().setAutoLayout(null);
        group.item(0).set({ width: 100 });
        h.get().syncAutoLayout();
        expect(gap(group)).not.toBe(10);
    });

    it('a preview records no history', () => {
        const { h, saveState } = setup();
        h.get().setAutoLayout({ gap: 10 }, { history: false });
        expect(saveState).not.toHaveBeenCalled();
    });

    it('adds and removes the background', () => {
        const { h, group } = setup();
        expect(h.get().setLayoutFrame(true)).toBe(false); // no auto layout yet
        h.get().setAutoLayout({ gap: 10, pad: 8 });
        h.get().setLayoutFrame(true);
        expect(group.size()).toBe(3);
        expect(Math.round(group.item(0).width)).toBe(106);
        h.get().setLayoutFrame(false);
        expect(group.size()).toBe(2);
    });
});
