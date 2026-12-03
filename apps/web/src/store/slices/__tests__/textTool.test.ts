/** Text tool (T): click the board to type there, drag for a box width, click a text to edit it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fabric from 'fabric';
import { createTextSlice } from '@/store/slices/createTextSlice';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';

/* eslint-disable @typescript-eslint/no-explicit-any */

let canvas: any;
let h: any;
let editShapeText: any;
let paused: number;

const pointer = (x: number, y: number, button = 0) => ({ e: { button }, scenePoint: { x, y } });
const drag = (from: [number, number], to: [number, number], button = 0) => {
    canvas.fire('mouse:down', pointer(...from, button));
    canvas.fire('mouse:move', pointer(...to, button));
    canvas.fire('mouse:up', pointer(...to, button));
};
const click = (x: number, y: number, button = 0) => drag([x, y], [x, y], button);
const last = () => canvas.getObjects().at(-1);

beforeEach(() => {
    canvas = createFakeCanvas();
    canvas.getVpCenter = () => new fabric.Point(100, 100);
    paused = 0;
    editShapeText = vi.fn();
    h = createHarness([createTextSlice as any], {
        canvas: null,
        activeTool: 'select',
        saveState: vi.fn(),
        pauseHistory: () => paused++,
        resumeHistory: () => paused--,
        setActiveTool: (activeTool: string) => h.set({ activeTool }),
        editShapeText,
    });
    h.set({ canvas });
    vi.spyOn(fabric.Textbox.prototype, 'enterEditing').mockReturnThis();
    vi.spyOn(fabric.Textbox.prototype, 'setCursorByClick').mockReturnThis();
});
afterEach(() => vi.restoreAllMocks());

describe('Text tool (T)', () => {
    it('picking the tool adds nothing; a click starts an empty text there and goes back to Select', () => {
        h.set({ activeTool: 'text' });
        expect(canvas.getObjects()).toHaveLength(0);
        click(120, 80);
        expect(canvas.getObjects()).toHaveLength(1);
        expect(last()).toMatchObject({ type: 'textbox', text: '', left: 120, originX: 'left' });
        expect(Math.abs(last().getCenterPoint().y - 80)).toBeLessThan(1); // the first line sits on the pointer
        expect(last().enterEditing).toHaveBeenCalled();
        expect(h.get().activeTool).toBe('select');
        click(300, 300); // one text per pick
        expect(canvas.getObjects()).toHaveLength(1);
    });

    it('a drag (any direction) sets the width of the box and its top-left corner', () => {
        h.set({ activeTool: 'text' });
        drag([400, 200], [100, 120]);
        expect(last()).toMatchObject({ left: 100, top: 120, width: 300 });
    });

    it('a click on a text edits it, on a text shape too; on anything else it adds a text', () => {
        const tb = new fabric.Textbox('Hi', {
            left: 0,
            top: 0,
            width: 100,
            originX: 'left',
            originY: 'top',
        });
        const note: any = new fabric.Rect({ left: 300, top: 300, width: 50, height: 50 });
        note.isTextShape = true;
        const rect = new fabric.Rect({ left: 600, top: 600, width: 50, height: 50 });
        canvas.add(tb, note, rect);

        h.set({ activeTool: 'text' });
        click(10, 10);
        expect(canvas.getActiveObject()).toBe(tb);
        expect(tb.enterEditing).toHaveBeenCalled();
        h.set({ activeTool: 'text' });
        click(300, 300);
        expect(editShapeText).toHaveBeenCalledWith(note);
        expect(canvas.getObjects()).toHaveLength(3);
        h.set({ activeTool: 'text' });
        click(600, 600);
        expect(canvas.getObjects()).toHaveLength(4);
    });

    it('a locked text is not edited', () => {
        const tb = new fabric.Textbox('Hi', { left: 50, top: 50, width: 100 });
        (tb as any)._locked = true;
        canvas.add(tb);
        h.set({ activeTool: 'text' });
        click(50, 50);
        expect(canvas.getActiveObject()).not.toBe(tb);
    });

    it('only the primary button; Escape goes back to Select', () => {
        h.set({ activeTool: 'text' });
        click(10, 10, 2);
        expect(canvas.getObjects()).toHaveLength(0);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(h.get().activeTool).toBe('select');
    });

    it('left empty it goes away; history waits until the typing ends', () => {
        h.set({ activeTool: 'text' });
        click(10, 10);
        expect(paused).toBe(1);
        last().fire('editing:exited');
        expect(canvas.getObjects()).toHaveLength(0);
        expect(paused).toBe(0);

        h.set({ activeTool: 'text' });
        click(10, 10);
        last().set({ text: 'Hello' });
        last().fire('editing:exited');
        last().fire('editing:exited'); // edited again later
        expect(canvas.getObjects()).toHaveLength(1);
        expect(paused).toBe(0);
    });

    it('a board closed while typing never leaves history paused', () => {
        h.set({ activeTool: 'text' });
        click(10, 10);
        h.set({ canvas: null });
        expect(paused).toBe(0);
    });

    it('a preset from the panel ends the tool and still lands in the middle of the view', () => {
        h.set({ activeTool: 'text' });
        h.get().addText({ text: 'Heading' });
        expect(h.get().activeTool).toBe('select');
        expect(last()).toMatchObject({ text: 'Heading', left: 100, top: 100 });
        expect(paused).toBe(0);
    });
});
