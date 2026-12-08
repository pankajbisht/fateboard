import { test, expect } from './fixtures';

test('BUG-274: on a phone the settings content starts near the top', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/setting');
    await expect(page.getByRole('searchbox', { name: 'Search settings' })).toBeVisible();
    const main = (await page.getByRole('main').boundingBox())!;
    expect(main.y).toBeLessThan(220);
    await page.screenshot({ path: 'test-results/phone-settings.png' });
});

test('BUG-218: a short screen shows that the tool rail has more below', async ({
    editor,
    page,
}) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await editor.open();
    const rail = page.getByRole('navigation', { name: 'Editor tools and panels' });
    await expect(rail).toHaveCSS('background-attachment', 'local, scroll');
});
