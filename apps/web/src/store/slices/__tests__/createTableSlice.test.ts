/** Tables on the board: add, choose a cell, change, style with the text tools and the palette. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as fabric from 'fabric';
import { createTableSlice } from '@/store/slices/createTableSlice';
import { createTextSlice } from '@/store/slices/createTextSlice';
import { collectPaintTargets } from '@/store/slices/colorSystemFixes';
import { cellText, type TableGroup } from '@/lib/table/tableGroup';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';

/* eslint-disable @typescript-eslint/no-explicit-any */

let canvas: any;
let h: any;
let saveState: any;
const table = () => canvas.getObjects().at(-1) as TableGroup;
/** A click in the middle of a cell. */
const click = (row: number, col: number) => {
    const t = table();
    const scenePoint = new fabric.Point(0, 0).transform(
        cellText(t, { row, col })!.calcTransformMatrix(),
    );
    const opt = { e: { button: 0 }, target: t, isClick: true, scenePoint };
    canvas.fire('mouse:down:before', opt);
    canvas.setActiveObject(t);
    canvas.fire('mouse:up', opt);
};

beforeEach(() => {
    canvas = createFakeCanvas();
    canvas.getVpCenter = () => new fabric.Point(400, 300);
    saveState = vi.fn();
    h = createHarness([createTextSlice as any, createTableSlice as any], {
        canvas: null,
        activeTool: 'select',
        saveState,
        updateFromFabric: vi.fn(),
    });
    h.set({ canvas });
});

describe('tables', () => {
    it('adds a selected 3 × 3 table in the middle of the view and shows it in the panel', () => {
        expect(h.get().addTable()).toBe(true);
        expect(table().getCenterPoint()).toMatchObject({ x: 400, y: 300 });
        expect(h.get().tableInfo).toMatchObject({ rows: 3, cols: 3, header: true, cell: null });
    });

    it('the first click selects, the next one chooses a cell; leaving the table forgets it', () => {
        h.get().addTable();
        canvas.discardActiveObject();
        click(1, 2);
        expect(h.get().tableInfo?.cell ?? null).toBeNull();
        click(1, 2);
        expect(h.get().tableInfo.cell).toEqual({ row: 1, col: 2 });
        canvas.discardActiveObject();
        expect(h.get().tableInfo).toBeNull();
        expect(table().__cell).toBeNull();
    });

    it('changes are one undo step each, a preview is none; a locked table does not change', () => {
        h.get().addTable();
        saveState.mockClear();
        expect(h.get().changeTable({ type: 'count', axis: 'row', n: 5 })).toBe(true);
        expect(h.get().tableInfo.rows).toBe(5);
        expect(h.get().updateFromFabric).toHaveBeenCalledWith(table()); // the W / H fields follow
        expect(saveState).toHaveBeenCalledTimes(1);
        h.get().changeTable({ type: 'line', width: 4 }, { history: false });
        expect(saveState).toHaveBeenCalledTimes(1);
        table()._locked = true;
        expect(h.get().changeTable({ type: 'count', axis: 'row', n: 2 })).toBe(false);
    });

    it('deleting the chosen cell’s row forgets the cell when it is gone', () => {
        h.get().addTable();
        click(2, 0);
        h.get().changeTable({ type: 'delete', axis: 'row', at: 2 });
        expect(h.get().tableInfo).toMatchObject({ rows: 2, cell: null });
    });

    it('text tools and fill work on the chosen cell, else on all; the palette never paints words', () => {
        h.get().addTable();
        h.get().updateText({ fontSize: 30 });
        expect(cellText(table(), { row: 2, col: 2 })!.fontSize).toBe(30);
        click(1, 1);
        h.get().updateText({ fontSize: 50 });
        expect(cellText(table(), { row: 1, col: 1 })!.fontSize).toBe(50);
        expect(cellText(table(), { row: 2, col: 2 })!.fontSize).toBe(30);
        expect(collectPaintTargets([table()], 'fill')).toHaveLength(1);
        const lines = collectPaintTargets([table()], 'stroke');
        expect(lines).toHaveLength(9);
        expect(lines.every((o) => o instanceof fabric.Rect)).toBe(true);
    });

    it('a resize goes into the cells', () => {
        h.get().addTable();
        table().set({ scaleX: 2 });
        canvas.fire('object:modified', { target: table() });
        expect(table().scaleX).toBe(1);
        expect(h.get().tableInfo.colWidth).toBe(320);
    });

    it('does nothing without a canvas or a table', () => {
        h.set({ canvas: null });
        expect(h.get().addTable()).toBe(false);
        expect(h.get().changeTable({ type: 'header', on: false })).toBe(false);
        expect(h.get().editTableCell(new fabric.Rect(), { row: 0, col: 0 })).toBe(false);
    });
});
