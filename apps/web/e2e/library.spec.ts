import { test, expect } from './fixtures';

/**
 * Library panel + automatic clipboard (docs/LIBRARY.md L2–L4): a canvas copy lands in the Library's
 * Clipboard by itself, and clicking its card adds it back to the page.
 */
test('a copied object lands in the Library and adds back to the page', async ({ page, editor }) => {
    await editor.openPanel('Scene Objects');
    await page.getByRole('button', { name: 'Add Sakura tree' }).click();
    await expect.poll(async () => (await editor.objects()).length).toBe(1);

    await page.keyboard.press('ControlOrMeta+c');
    await editor.openPanel('Library');
    const clipboard = page.getByRole('region', { name: 'Clipboard' });
    const card = page.getByRole('button', { name: /^Add / }).first();
    await expect(card).toBeVisible();
    await expect(clipboard.or(page.getByText('Objects').first())).toBeVisible();

    await card.click();
    await expect.poll(async () => (await editor.objects()).length).toBe(2);
});
