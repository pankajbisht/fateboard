/** Copy style / paste style, select similar, and Export › Only the selection. */
import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

const fills = async (editor: { objects: () => Promise<{ fill: string | null }[]> }) =>
    (await editor.objects()).map((o) => o.fill);

test('a look is copied to another object, then similar objects are selected', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await page
        .getByRole('button', { name: /^Blue 500/ })
        .first()
        .click();
    await expect.poll(() => fills(editor)).toEqual(['#2b7fff']);
    await page.keyboard.press('ControlOrMeta+Alt+c');

    await editor.addShape('Circle');
    await page.keyboard.press('ControlOrMeta+Alt+v');
    await expect.poll(() => fills(editor)).toEqual(['#2b7fff', '#2b7fff']);

    const box = (await editor.settledCanvasBox())!;
    const b = await page.evaluate(() => window.__fateboard!.bounds(1));
    const k = box.width / b.canvasWidth;
    const at = [box.x + (b.left + b.width / 2) * k, box.y + (b.top + b.height / 2) * k] as const;
    await page.mouse.click(...at, { button: 'right' });
    await page.getByRole('menuitem', { name: /Select same fill/ }).click();
    await expect.poll(async () => (await editor.selection()).length).toBe(2);
});

test('Only the selection: a small SVG with the selected object alone', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await editor.addShape('Circle'); // selected
    await editor.openDockTab('Export');
    await page.getByRole('combobox', { name: /format/i }).click();
    await page.getByRole('option', { name: 'SVG' }).click();
    await page.getByRole('switch', { name: 'Only the selection' }).click();
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: /^Export SVG$/ }).click(),
    ]);
    const svg = readFileSync(await download.path(), 'utf8');
    expect(svg.match(/<(path|rect|circle|ellipse)\b/g)).toHaveLength(1);
    await expect.poll(async () => (await editor.objects()).length).toBe(2); // nothing hidden after
});
