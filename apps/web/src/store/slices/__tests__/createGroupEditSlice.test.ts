/** Editing inside a group, with the real store, real Fabric groups and the fake canvas. */
import { Group, Point, Rect } from 'fabric';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '@store';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { tick } from '@/test/sliceHarness';

type Any = Record<string, unknown>;
const state = () => useStore.getState();
let canvas: ReturnType<typeof createFakeCanvas>;
let before: ReturnType<typeof state>;

const rect = (left: number, more: Any = {}) =>
    new Rect({
        left,
        top: 0,
        width: 20,
        height: 20,
        strokeWidth: 0,
        originX: 'left',
        originY: 'top',
        ...more,
    });
const group = (props: Any = {}) => new Group([rect(0), rect(100), rect(200)], props);

beforeEach(() => {
    before = state();
    canvas = createFakeCanvas();
    useStore.setState({ canvas: canvas as never, activeTool: 'select' });
});
afterEach(() => {
    state().leaveGroup(false);
    useStore.setState({ canvas: before.canvas, activeTool: before.activeTool });
});
const put = (g: Group) => {
    g.canvas = canvas as never;
    canvas.add(g);
    canvas.setActiveObject(g);
    return g;
};

describe('editing inside a group', () => {
    it('picks the part under the pointer; the saved group is never an open one', () => {
        const g = put(group());
        canvas.fire('mouse:dblclick', { target: g, scenePoint: new Point(110, 10) });
        expect(state().groupEditDepth).toBe(1);
        expect(canvas.getActiveObject()).toBe(g.item(1));
        expect(g.interactive).toBe(true);
        expect(g.toObject()).toMatchObject({ interactive: false, subTargetCheck: false });

        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
        expect(state().groupEditDepth).toBe(0);
        expect(g.interactive).toBe(false);
        expect(canvas.getActiveObject()).toBe(g);
        expect(Object.hasOwn(g, 'toObject')).toBe(false);
    });

    it('closes when something outside is picked or the tool changes', () => {
        const g = put(group());
        const other = rect(500);
        canvas.add(other);
        state().enterGroup(g);
        canvas.setActiveObject(other);
        canvas.fire('selection:updated');
        expect(state().groupEditDepth).toBe(0);
        canvas.setActiveObject(g);
        state().enterGroup();
        state().setActiveTool('pan');
        expect(g.interactive).toBe(false);
    });

    it('leaves groups with their own editor alone', () => {
        const table = Object.assign(group(), { tableData: {} });
        const locked = Object.assign(group(), { _locked: true });
        expect([state().enterGroup(put(table)), state().enterGroup(put(locked))]).toEqual([
            false,
            false,
        ]);
        expect(state().groupEditDepth).toBe(0);
    });

    it('Delete, Duplicate, order and nudge act on the part, in page px also in a scaled group', async () => {
        const g = put(group({ scaleX: 2, scaleY: 2 }));
        state().enterGroup(g);
        const part = g.item(0) as Rect;
        expect(canvas.getActiveObject()).toBe(part);

        const at = part.getXY();
        state().nudgeSelection(10, 0);
        expect(part.getXY().x - at.x).toBeCloseTo(10);

        await state().duplicate();
        expect(g.size()).toBe(4);
        const copy = g.item(1) as Rect;
        expect(canvas.getActiveObject()).toBe(copy);
        expect(copy.getXY().x).toBeCloseTo(part.getXY().x);
        expect(copy.getScaledWidth()).toBeCloseTo(part.getScaledWidth());

        state().bringToFront();
        expect(g.item(3)).toBe(copy);
        expect(canvas.getObjects()).toEqual([g]);

        state().removeLayer();
        expect(g.size()).toBe(3);
        expect(canvas.getObjects()).toEqual([g]);
        await tick(200);
    });

    it('a part copied out of the group stands on the page where it was seen', async () => {
        const g = put(group({ scaleX: 2, scaleY: 2 }));
        state().enterGroup(g);
        const part = g.item(0) as Rect;
        const seen = part.getBoundingRect();
        await state().copy();
        const copy = state().clipboard as unknown as Rect;
        copy.setCoords();
        expect(copy.getBoundingRect().left).toBeCloseTo(seen.left);
        expect(copy.getBoundingRect().width).toBeCloseTo(seen.width);
    });

    it('deleting the last part removes the empty group', () => {
        const g = put(new Group([rect(0)]));
        state().enterGroup(g);
        state().removeLayer();
        expect(canvas.getObjects()).toEqual([]);
        expect(state().groupEditDepth).toBe(0);
    });
});

describe('double-click on a placed character or scene', () => {
    it.each([
        ['characterData', 'openCharacterStudio'],
        ['sceneData', 'openSceneStudio'],
    ] as const)('%s opens its studio, unless locked or another tool is on', (key, action) => {
        const open = vi.fn(async () => {});
        const real = state()[action];
        useStore.setState({ [action]: open });
        const g = put(Object.assign(group(), { [key]: {} }));
        const dblclick = () => canvas.fire('mouse:dblclick', { target: g });

        dblclick();
        expect(open).toHaveBeenCalledTimes(1);
        expect(state().groupEditDepth).toBe(0);

        Object.assign(g, { _locked: true });
        dblclick();
        Object.assign(g, { _locked: false });
        useStore.setState({ activeTool: 'draw' as never });
        dblclick();
        expect(open).toHaveBeenCalledTimes(1);
        useStore.setState({ [action]: real });
    });
});
