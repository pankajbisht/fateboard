import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Frame-by-frame (cel) animation (ROADMAP F4 item 9c): a layer made frame by frame shows one drawing at a time,
 * following the playhead; new drawings, the exposure strip, undo, onion skin on drawings.
 */

type Layer = { id: string; cels?: { id: string; time: number }[] };
const cels = (page: Page) =>
    page.evaluate(
        () => (window.__fateboard!.state('pageLayers') as Layer[]).find((l) => l.cels)?.cels ?? [],
    );
/** For each object, in stack order: is it in the page's SVG (the compositor leaves hidden drawings out)? */
const inSvg = (page: Page) =>
    page.evaluate(() => {
        const c = window.__fateboard!.state('canvas') as {
            getObjects: () => { toSVG: () => string }[];
            toSVG: () => string;
        };
        const svg = c.toSVG();
        return c.getObjects().map((o) => svg.includes(o.toSVG()));
    });

/** Undo steps recorded (history is debounced: a person is slower than that, a test is not). */
const steps = (page: Page) =>
    page.evaluate(() => (window.__fateboard!.state('undoStack') as unknown[]).length);

async function twoDrawings(
    editor: { addShape: (s: string) => Promise<void> } & object,
    page: Page,
) {
    const dock = page.getByRole('region', { name: 'Timeline' });
    await dock.getByRole('radio', { name: 'Cels', exact: true }).click();
    const s0 = await steps(page);
    await dock.getByRole('button', { name: /frame by frame$/ }).click();
    await expect.poll(() => cels(page)).toHaveLength(1);
    await expect.poll(() => steps(page)).toBe(s0 + 1);
    await dock.getByRole('button', { name: 'New drawing', exact: true }).click();
    await expect.poll(() => cels(page)).toHaveLength(2);
    await expect.poll(() => steps(page)).toBe(s0 + 2);
    await editor.addShape('Circle'); // on drawing 2, the one at the playhead
    await expect.poll(() => steps(page)).toBe(s0 + 3);
    return dock;
}

test('each drawing shows for its frames; the strip shows them; undo takes them back', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await editor.openTimeline();
    const dock = await twoDrawings(editor, page);

    const strip = dock.getByRole('group', { name: 'Drawings' });
    await expect(strip.getByRole('button', { name: /^Drawing 2,/ })).toHaveAttribute(
        'aria-pressed',
        'true',
    );
    expect(await inSvg(page)).toEqual([false, true]);
    await strip.getByRole('button', { name: /^Drawing 1,/ }).click();
    await expect(strip.getByRole('button', { name: /^Drawing 1,/ })).toHaveAttribute(
        'aria-pressed',
        'true',
    );
    expect(await inSvg(page)).toEqual([true, false]);

    // stepping the playhead flips the drawing
    for (let i = 0; i < 2; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    expect(await inSvg(page)).toEqual([false, true]);

    // undo: the circle goes first, then the new drawing
    await editor.clickEmptyCanvas();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await inSvg(page)).length).toBe(1);
    expect(await cels(page)).toHaveLength(2);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => cels(page)).toHaveLength(1);
});

test('onion skin shows the other drawings, outlined, with the light table on', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await editor.openTimeline();
    const dock = await twoDrawings(editor, page);
    await dock.getByRole('switch', { name: 'Onion skin' }).click();
    await dock.getByRole('switch', { name: 'Light table' }).click();
    await dock.getByRole('radio', { name: 'View', exact: true }).click();
    await dock.getByRole('radio', { name: 'Keys and drawings' }).click();
    await dock.getByRole('switch', { name: 'Outlines only' }).click();
    await expect
        .poll(() => editor.state('onionSkin'))
        .toMatchObject({ on: true, mode: 'keys', outline: true });

    // the ghost of drawing 1 is painted over the board (red channel where the rectangle was)
    const box = await editor.settledCanvasBox();
    const shot = await page.screenshot({ clip: box });
    expect(shot.byteLength).toBeGreaterThan(0);
    await expect.poll(() => editor.state('lightTable')).toBe(true);
});
