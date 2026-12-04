/** Text on a path and find and replace, as store actions on real Fabric objects. */
import { Circle, IText, Rect, Textbox, type FabricObject } from 'fabric';
import { describe, expect, it, vi } from 'vitest';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { createFindTextSlice } from '../createFindTextSlice';
import { createTextPathSlice } from '../createTextPathSlice';

const setup = (objects: FabricObject[], more: object = {}) => {
    const canvas = createFakeCanvas(objects);
    let picked: FabricObject[] = objects;
    canvas.getActiveObjects = () => picked;
    canvas.getActiveObject = () => picked[0];
    canvas.setActiveObject = (o: FabricObject) => (picked = [o]);
    canvas.discardActiveObject = () => undefined;
    const saveState = vi.fn();
    const h = createHarness([createTextPathSlice, createFindTextSlice] as never[], {
        canvas,
        saveState,
        ...more,
    });
    return { h, canvas, saveState };
};

describe('text on a path', () => {
    it('runs along a copy of the outline at its place, smaller when it is too long; the shape stays', async () => {
        const circle = new Circle({
            radius: 20,
            left: 300,
            top: 200,
            scaleX: 2,
            scaleY: 2,
            strokeWidth: 0,
        });
        const text = new Textbox(`A long line\n${'of words '.repeat(60)}`, { fontSize: 60 });
        vi.spyOn(IText.prototype, 'calcTextWidth').mockReturnValue(5000); // jsdom measures 0
        const { h, canvas } = setup([circle, text]);
        expect(h.get().putTextOnPath()).toBe(true);
        const [shape, made] = canvas.getObjects() as [Circle, IText];
        expect(shape).toBe(circle);
        expect(canvas.getObjects()).toHaveLength(2);
        expect(made.path).toBeDefined();
        expect(made.text).not.toContain('\n');
        expect(made.fontSize).toBeLessThan(60);
        expect(made.width).toBeCloseTo(80); // the circle on the page
        expect(made.getCenterPoint().x).toBeCloseTo(circle.getCenterPoint().x);

        expect(h.get().setTextPath({ side: 'right', start: 25 })).toBe(true);
        const saved = made.toObject();
        const back = (await IText.fromObject(saved as never)) as IText;
        expect([back.pathSide, back.pathStartOffset]).toEqual(['right', 25]); // survives a reload
        expect(back.path?.path.length).toBe(made.path!.path.length);

        expect(h.get().takeTextOffPath()).toBe(true);
        expect(made.path).toBeUndefined();
        expect(made.getCenterPoint().x).toBeCloseTo(circle.getCenterPoint().x);
    });

    it('needs one text and one shape', () => {
        expect(setup([new Rect(), new Rect()]).h.get().putTextOnPath()).toBe(false);
        expect(
            setup([new Textbox('a'), new Textbox('b')])
                .h.get()
                .putTextOnPath(),
        ).toBe(false);
        expect(setup([]).h.get().takeTextOffPath()).toBe(false);
    });
});

describe('find and replace on the page', () => {
    it('replaces in one undo step, keeps the look of other characters and leaves locked objects', () => {
        const text = new Textbox('red fish, red boat');
        text.setSelectionStyles({ fill: '#ff0000' }, 10, 13); // the second "red"
        const locked = Object.assign(new Textbox('red'), { _locked: true });
        const { h, saveState } = setup([text, locked], {
            pages: [
                { id: 'a', name: 'Page 1' },
                { id: 'b', name: 'Page 2', canvasJSON: { objects: [{ text: 'Red' }] } },
            ],
            currentPageId: 'a',
        });
        expect(h.get().countText('red')).toEqual({
            here: 3,
            pages: [{ id: 'b', name: 'Page 2', count: 1 }],
        });
        expect(h.get().replaceAllText('fish', 'whale')).toBe(1);
        expect(text.text).toBe('red whale, red boat');
        expect(text.getStyleAtPosition(11).fill).toBe('#ff0000'); // moved along with its word
        saveState.mockClear();
        expect(h.get().replaceAllText('red', 'blue')).toBe(2);
        expect([text.text, locked.text]).toEqual(['blue whale, blue boat', 'red']);
        expect(saveState.mock.calls).toEqual([[true], [true]]);
        expect(h.get().replaceAllText('nowhere', 'x')).toBe(0);
    });
});
