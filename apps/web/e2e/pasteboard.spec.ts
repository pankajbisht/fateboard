import { expect, test, type Editor } from './fixtures';

/*
 * BUG-234 / Q2 (amended 2026-12-02): the grey area around the design page is a pasteboard. Shapes past the page
 * edge are drawn there in full colour and can be selected; the page, saved files and exports stay the page.
 */

const pageRect = (editor: Editor) => editor.page.evaluate(() => window.__fateboard!.pageRect()!);

/** Moves the only object so that its centre is at page (x, y), through Fabric like a drag would. */
const moveTo = (editor: Editor, x: number, y: number) =>
    editor.page.evaluate(
        ([px, py]) => {
            const c = window.__fateboard!.state('canvas') as any;
            const o = c.getObjects().find((v: any) => !v.excludeFromExport);
            c.discardActiveObject();
            o.set({ fill: '#ff0000' });
            o.setXY({ x: px, y: py }, 'center', 'center');
            o.setCoords();
            c.fire('object:modified', { target: o });
            c.renderAll();
        },
        [x, y],
    );

/** The colour the board's canvas shows at a client point (null: no canvas there). */
const colourAt = (editor: Editor, x: number, y: number) =>
    editor.page.evaluate(
        ([cx, cy]) => {
            const el = document.querySelector('canvas.lower-canvas') as HTMLCanvasElement;
            const r = el.getBoundingClientRect();
            if (cx < r.left || cy < r.top || cx >= r.right || cy >= r.bottom) return null;
            const px = Math.floor((cx - r.left) * (el.width / r.width));
            const py = Math.floor((cy - r.top) * (el.height / r.height));
            return [...el.getContext('2d')!.getImageData(px, py, 1, 1).data];
        },
        [x, y],
    );

const RED = [255, 0, 0, 255];

test('a shape outside the page is drawn in full colour and can be selected and dragged', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await moveTo(editor, 0, 540); // half on the page, half past its left edge
    // zoomed out, so there is grey area on every side
    for (let i = 0; i < 3; i++)
        await page.getByRole('button', { name: 'Zoom out' }).first().click();
    const at = async (x: number, y: number) => {
        const r = await pageRect(editor);
        const k = r.width / 1920;
        return { x: r.left + x * k, y: r.top + y * k };
    };
    const outside = await at(-30, 540);
    await expect.poll(() => colourAt(editor, outside.x, outside.y)).toEqual(RED);

    // completely outside: still there, a click selects it
    await moveTo(editor, -300, 540);
    const far = await at(-300, 540);
    await expect.poll(() => colourAt(editor, far.x, far.y)).toEqual(RED);
    await page.mouse.click(far.x, far.y);
    await expect.poll(async () => (await editor.selection()).length).toBe(1);

    // dragged along the grey area it leaves no trail behind
    await page.mouse.move(far.x, far.y);
    await page.mouse.down();
    await page.mouse.move(far.x, far.y - 60, { steps: 4 });
    await page.mouse.move(far.x, far.y - 120, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => colourAt(editor, far.x, far.y - 120)).toEqual(RED);
    await expect.poll(async () => (await colourAt(editor, far.x, far.y + 5))?.[3]).toBe(0);
});

test('the board scrolls past the page at the fit; Fit to screen brings the page back', async ({
    editor,
    page,
}) => {
    const start = await pageRect(editor);
    const board = (await page.locator('[data-board-scroll]').boundingBox())!;
    expect(Math.abs(start.left + start.width / 2 - (board.x + board.width / 2))).toBeLessThan(12);
    await page.mouse.move(board.x + board.width / 2, board.y + board.height / 2);
    await page.mouse.wheel(-300, -200);
    await expect.poll(async () => (await pageRect(editor)).left).toBeGreaterThan(start.left + 200);
    await page.getByRole('button', { name: 'Fit to screen' }).click();
    await expect
        .poll(async () => Math.abs((await pageRect(editor)).left - start.left))
        .toBeLessThan(2);
    expect(Math.abs((await pageRect(editor)).top - start.top)).toBeLessThan(2);
});

test('an exported page contains only the page', async ({ editor }) => {
    await editor.addShape('Rectangle');
    await moveTo(editor, -300, 540);
    const out = await editor.page.evaluate(() => {
        const c = window.__fateboard!.state('canvas') as any;
        const el = c.toCanvasElement(1) as HTMLCanvasElement;
        const data = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
        let red = 0;
        for (let i = 0; i < data.length; i += 4)
            if (data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 0) red++;
        return { size: [el.width, el.height], red };
    });
    expect(out).toEqual({ size: [1920, 1080], red: 0 });
});

test('the keyboard can reach the board; a click and arrow keys move the shape without a focus ring', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    const board = page.getByRole('region', { name: 'Board' });
    const b = await editor.settledCanvasBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const top = () => page.evaluate(() => window.__fateboard!.bounds(0).top);
    const before = { shape: await top(), scroll: await board.evaluate((el) => el.scrollTop) };
    await page.keyboard.press('ArrowDown');
    await expect.poll(top).toBeGreaterThan(before.shape);
    expect(await board.evaluate((el) => el.scrollTop)).toBe(before.scroll);
    await expect(board).not.toHaveCSS('outline-style', 'solid');

    await page.getByRole('button', { name: 'Zoom out' }).first().focus();
    await page.keyboard.press('Shift+Tab'); // a keyboard user: the next focus shows a ring
    await board.focus();
    await expect(board).toHaveCSS('outline-style', 'solid');
});
