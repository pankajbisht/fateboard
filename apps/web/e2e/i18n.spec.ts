import { test, expect } from './fixtures';

/** Settings > Language (i18n, 2026-12-01): Japanese labels where translated, English elsewhere. */
test('Japanese turns the rail and Settings Japanese', async ({ page }) => {
    await page.goto('/setting');
    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: '日本語' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '設定' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe('ja');

    await page.goto('/draw');
    const rail = page.getByRole('navigation', { name: 'Editor tools and panels' });
    await expect(rail.getByRole('button', { name: '図形', exact: true })).toBeVisible();
    await expect(rail.getByRole('button', { name: 'ライブラリ', exact: true })).toBeVisible();
});
