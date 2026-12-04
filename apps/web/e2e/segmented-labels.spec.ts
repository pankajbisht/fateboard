import { test, expect } from './fixtures';

/** Segmented controls show their whole labels (BUG-168, BUG-275, BUG-289): "System", not "Sys…". */
const cutLabels = (page: import('@playwright/test').Page) =>
    page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[role="radiogroup"] [role="radio"] span')]
            .filter((el) => el.offsetParent && el.scrollWidth > el.clientWidth)
            .map((el) => `${el.closest('[role=radiogroup]')!.ariaLabel}: ${el.textContent}`),
    );

for (const width of [1280, 390])
    test(`Settings labels are whole at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/setting');
        await expect(page.getByRole('radiogroup').first()).toBeVisible();
        expect(await cutLabels(page)).toEqual([]);
    });

test('Character Studio tabs are whole', async ({ editor, page }) => {
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: /^Meera/ }).click();
    const tabs = page.getByRole('radiogroup', { name: 'Studio tabs' });
    await expect(tabs).toBeVisible();
    expect(await cutLabels(page)).toEqual([]);
    await page.getByRole('radio', { name: 'Scene', exact: true }).click();
    await expect(tabs).toBeHidden();
    expect(await cutLabels(page)).toEqual([]);
});
