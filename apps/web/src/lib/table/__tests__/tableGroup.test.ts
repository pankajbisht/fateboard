/** Tables: structure changes keep the words and looks in place, rows grow with their text, scale goes into cells. */
import { beforeEach, describe, expect, it } from 'vitest';
import * as fabric from 'fabric';
import {
    applyTableChange,
    buildTable,
    cellAt,
    cellText,
    isTable,
    layoutTable,
    tablePaintTargets,
    tableTexts,
    type TableGroup,
} from '../tableGroup';

let t: TableGroup;
const words = () =>
    t.tableData.rows.map((_, row) =>
        t.tableData.cols.map((_c, col) => cellText(t, { row, col })!.text).join('|'),
    );

beforeEach(() => {
    t = buildTable(3, 2, 1, { x: 500, y: 400 });
    'abcdef'.split('').forEach((ch, i) => tableTexts(t)[i]!.set({ text: ch }));
    layoutTable(t);
});

describe('table structure', () => {
    it('starts centred on its point, with a header row', () => {
        expect(isTable(t)).toBe(true);
        expect(t.getCenterPoint()).toMatchObject({ x: 500, y: 400 });
        expect(t.width).toBe(2 * 160 + 1);
        expect(cellText(t, { row: 0, col: 0 })!.fontWeight).toBe('bold');
        expect(cellText(t, { row: 1, col: 0 })!.fontWeight).toBe('normal');
    });

    it('inserts and deletes rows and columns around the words', () => {
        applyTableChange(t, { type: 'insert', axis: 'row', at: 2 });
        expect(words()).toEqual(['a|b', 'c|d', '|', 'e|f']);
        applyTableChange(t, { type: 'insert', axis: 'col', at: 1 });
        expect(words()).toEqual(['a||b', 'c||d', '||', 'e||f']);
        applyTableChange(t, { type: 'delete', axis: 'row', at: 1 });
        applyTableChange(t, { type: 'delete', axis: 'col', at: 1 });
        expect(words()).toEqual(['a|b', '|', 'e|f']);
        expect(isTable(t)).toBe(true);
    });

    it('nothing goes above the header; a row under it is a body row', () => {
        applyTableChange(t, { type: 'insert', axis: 'row', at: 0 });
        expect(words()[0]).toBe('a|b');
        expect(cellText(t, { row: 1, col: 0 })!.fontWeight).toBe('normal');
        applyTableChange(t, { type: 'delete', axis: 'row', at: 0 });
        expect(t.tableData.header).toBe(false);
    });

    it('counts stay within the limits and the last line stays', () => {
        applyTableChange(t, { type: 'count', axis: 'col', n: 99 });
        expect(t.tableData.cols).toHaveLength(12);
        applyTableChange(t, { type: 'count', axis: 'row', n: 0 });
        expect(words()).toHaveLength(1);
        expect(applyTableChange(t, { type: 'delete', axis: 'row', at: 0 })).toBe(false);
    });

    it('the top-left corner stays when the table grows, also turned', () => {
        t.rotate(30);
        const before = t.getPointByOrigin('left', 'top');
        applyTableChange(t, { type: 'count', axis: 'row', n: 8 });
        applyTableChange(t, { type: 'size', axis: 'col', at: 0, value: 400 });
        const after = t.getPointByOrigin('left', 'top');
        expect(after.x).toBeCloseTo(before.x);
        expect(after.y).toBeCloseTo(before.y);
    });
});

describe('table layout', () => {
    it('a row grows with its text', () => {
        const before = t.height;
        cellText(t, { row: 1, col: 0 })!.set({ text: '1\n2\n3\n4\n5' });
        layoutTable(t);
        expect(t.height).toBeGreaterThan(before);
    });

    it('a resize goes into the columns and rows; the words keep their size', () => {
        t.set({ scaleX: 2, scaleY: 3 });
        layoutTable(t);
        expect(t).toMatchObject({ scaleX: 1, scaleY: 1 });
        expect(t.tableData.cols).toEqual([320, 320]);
        expect(cellText(t, { row: 0, col: 0 })).toMatchObject({ fontSize: 18, scaleX: 1 });
    });

    it('finds the cell under a point', () => {
        expect(cellAt(t, { x: 500 - 80, y: 400 })).toEqual({ row: 1, col: 0 });
        expect(cellAt(t, { x: 500 + 80, y: 400 - 44 })).toEqual({ row: 0, col: 1 });
        expect(cellAt(t, { x: 0, y: 0 })).toBeNull();
    });

    it('a chosen cell takes the text tools and the fill alone; lines stay whole', () => {
        t.__cell = { row: 1, col: 1 };
        expect(tableTexts(t).map((x) => x.text)).toEqual(['d']);
        expect(tablePaintTargets(t, 'fill')).toHaveLength(1);
        expect(tablePaintTargets(t, 'stroke')).toHaveLength(6);
    });

    it('survives save and load', async () => {
        const json = JSON.parse(JSON.stringify(t.toObject(['tableData'])));
        const back = (await fabric.Group.fromObject(json)) as TableGroup;
        expect(isTable(back)).toBe(true);
        t = back;
        applyTableChange(t, { type: 'insert', axis: 'row', at: 3 });
        expect(words()).toEqual(['a|b', 'c|d', 'e|f', '|']);
        expect(t.getCenterPoint().x).toBeCloseTo(500);
    });
});
