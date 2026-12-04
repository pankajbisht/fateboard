/** Double-click a picture to crop it; Done is one undo step. */
import { expect, test } from './fixtures';

test('crop a picture to a square, undo, then cancel a crop', async ({ editor, page }) => {
    const svg = Buffer.from(
        await page.evaluate(() => {
            const c = document.createElement('canvas');
            c.width = 200;
            c.height = 100;
            c.getContext('2d')!.fillRect(0, 0, 200, 100);
            return c.toDataURL('image/png').split(',')[1]!;
        }),
        'base64',
    );
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open Board' }).first().click();
    await (await chooser).setFiles({ name: 'wide.png', mimeType: 'image/png', buffer: svg });
    const size = async () => {
        const [o] = await editor.objects();
        return o && [o.width, o.height];
    };
    await expect.poll(size).toEqual([200, 100]);
    await page.waitForTimeout(500); // the import is its own undo step

    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    await page.getByRole('combobox', { name: 'Crop shape' }).click();
    await page.getByRole('option', { name: '1:1' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect.poll(size).toEqual([100, 100]);

    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(size).toEqual([200, 100]);

    const box = await page.evaluate(() => window.__fateboard!.bounds(0));
    const canvas = (await editor.canvas.boundingBox())!;
    const pageRect = (await editor.settledCanvasBox())!;
    const scale = pageRect.width / box.canvasWidth;
    expect(canvas.width).toBeGreaterThan(0);
    await page.mouse.dblclick(
        pageRect.x + (box.left + box.width / 2) * scale,
        pageRect.y + (box.top + box.height / 2) * scale,
    );
    await expect(page.getByRole('toolbar', { name: 'Crop options' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('toolbar', { name: 'Crop options' })).toBeHidden();
    expect(await size()).toEqual([200, 100]);
});
