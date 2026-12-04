/** Guides dragged out of the rulers: kept with the page, undoable, and objects snap to them. */
import { expect, test } from './fixtures';

type Guides = { x: number[]; y: number[] };

test('drag a guide out of the ruler, snap a shape to it, remove it, undo', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await page.keyboard.press('v');
    await page.waitForTimeout(400);
    const box = (await editor.settledCanvasBox())!;
    const b = await page.evaluate(() => window.__fateboard!.bounds(0));
    const k = box.width / b.canvasWidth;
    const guides = () => editor.state<Guides>('rulerGuides');

    const ruler = (await page.locator('[data-ruler="vertical"]').boundingBox())!;
    const target = Math.round(b.left + b.width + 100);
    await page.mouse.move(ruler.x + 8, ruler.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + target * k, ruler.y + 220, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await guides()).x.length).toBe(1);
    const at = (await guides()).x[0]!;
    expect(Math.abs(at - target)).toBeLessThanOrEqual(2);

    // the right edge lands on the guide although the drag stops a few px short
    await page.keyboard.press('ControlOrMeta+;');
    const middle = { x: box.x + (b.left + b.width / 2) * k, y: box.y + (b.top + b.height / 2) * k };
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x + 95 * k, middle.y + 40, { steps: 8 });
    await page.mouse.up();
    const right = async () => {
        const r = await page.evaluate(() => window.__fateboard!.bounds(0));
        return Math.round(r.left + r.width);
    };
    expect(Math.abs((await right()) - at)).toBeLessThanOrEqual(1);

    // back onto the ruler = removed; undo brings it back
    await page.mouse.move(box.x + at * k, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(ruler.x + 5, box.y + 30, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await guides()).x).toEqual([]);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await guides()).x).toEqual([at]);
});
