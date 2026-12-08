import { expect, test } from './fixtures';

// BUG-297: in Firefox the picture chosen after Ctrl+O never arrived.
test('Ctrl+O opens the chooser and the chosen picture arrives', async ({ editor, page }) => {
    const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 40;
        c.getContext('2d')!.fillRect(0, 0, 40, 40);
        return c.toDataURL('image/png').split(',')[1];
    });
    const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.keyboard.press('ControlOrMeta+o'),
    ]);
    await chooser.setFiles({
        name: 'dot.png',
        mimeType: 'image/png',
        buffer: Buffer.from(b64, 'base64'),
    });
    await expect.poll(async () => (await editor.objects()).map((o) => o.type)).toEqual(['image']);
});
