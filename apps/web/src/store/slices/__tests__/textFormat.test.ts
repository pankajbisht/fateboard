/** Lists, superscript / subscript and clear formatting on the selected texts. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as fabric from 'fabric';
import { createTextSlice } from '@/store/slices/createTextSlice';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { scriptOf } from '../text/textFormat';

/* eslint-disable @typescript-eslint/no-explicit-any */

let canvas: any;
let h: any;
let saveState: any;
const add = (text: string, o: object = {}) => {
    const t = new fabric.Textbox(text, { width: 400, fontSize: 20, ...o }) as any;
    canvas.add(t);
    canvas.setActiveObject(t);
    return t;
};
/** As if typing with these characters highlighted. */
const highlight = (t: any, from: number, to: number) =>
    Object.assign(t, { isEditing: true, selectionStart: from, selectionEnd: to });

beforeEach(() => {
    canvas = createFakeCanvas();
    saveState = vi.fn();
    h = createHarness([createTextSlice as any], { canvas, saveState });
});

describe('toggleTextList', () => {
    it('makes a list of the whole text in one step and keeps bold words bold', () => {
        const t = add('one two\nthree', {
            styles: { 0: { 4: { fontWeight: 'bold' }, 5: { fontWeight: 'bold' } } },
        });
        h.get().toggleTextList('bullet');
        expect(t.text).toBe('• one two\n• three');
        expect(t.getStyleAtPosition(6).fontWeight).toBe('bold'); // the "t" of "two", moved by "• "
        expect(t.getStyleAtPosition(4).fontWeight).not.toBe('bold');
        expect(saveState).toHaveBeenCalledTimes(1);
        h.get().toggleTextList('bullet');
        expect(t.text).toBe('one two\nthree');
    });

    it('while typing only the selected lines, also after an emoji', () => {
        const t = add('👍 a\nb\nc');
        highlight(t, 4, 5); // "b" (an emoji is one character to Fabric)
        h.get().toggleTextList('number');
        expect(t.text).toBe('👍 a\n1. b\nc');
        expect([t.selectionStart, t.selectionEnd]).toEqual([7, 8]);
    });

    it('keeps Fabric’s hidden text field in step, or the next key would undo the list', () => {
        const t = add('a');
        highlight(t, 1, 1);
        t.hiddenTextarea = document.createElement('textarea');
        h.get().toggleTextList('bullet');
        expect(t.hiddenTextarea.value).toBe('• a');
        expect(t.hiddenTextarea.selectionStart).toBe(3);
    });

    it('a vertical text has no lists', () => {
        const t = add('a', { verticalText: true });
        h.get().toggleTextList('bullet');
        expect(t.text).toBe('a');
        expect(saveState).not.toHaveBeenCalled();
    });
});

describe('superscript and subscript', () => {
    it('needs highlighted characters, goes on and off', () => {
        const t = add('x2');
        h.get().setTextScript('super');
        expect(saveState).not.toHaveBeenCalled();
        highlight(t, 1, 2);
        h.get().setTextScript('super');
        expect(scriptOf(t)).toBe('super');
        expect(t.getStyleAtPosition(1)).toMatchObject({ fontSize: 12, deltaY: -7 });
        h.get().setTextScript('sub'); // from its normal size, not smaller and smaller
        expect(t.getStyleAtPosition(1).fontSize).toBeCloseTo(12);
        expect(scriptOf(t)).toBe('sub');
        h.get().setTextScript(null);
        expect(t.getStyleAtPosition(1).fontSize).toBeCloseTo(20);
        expect(scriptOf(t)).toBeNull();
    });

    it('stays raised when the whole text gets another size', () => {
        const t = add('x2');
        highlight(t, 1, 2);
        h.get().setTextScript('super');
        t.isEditing = false;
        h.get().updateText({ fontSize: 40 });
        expect(t.getStyleAtPosition(1)).toMatchObject({ fontSize: 24, deltaY: -14 });
    });
});

it('clear formatting: the highlighted characters, else the whole text; font, size and colour stay', () => {
    const t = add('ab', { fontWeight: 'bold', underline: true, fill: '#ff0000' });
    highlight(t, 0, 1);
    h.get().clearTextStyle();
    expect(t.getStyleAtPosition(0)).toMatchObject({ fontWeight: 'normal', underline: false });
    expect(t.fontWeight).toBe('bold');
    t.isEditing = false;
    h.get().clearTextStyle();
    expect(t).toMatchObject({ fontWeight: 'normal', underline: false, fill: '#ff0000' });
});
