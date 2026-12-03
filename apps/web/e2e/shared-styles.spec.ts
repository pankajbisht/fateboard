/** Styles tab: one colour, two pages, changed in one place; saved with the project. */
import { expect, test } from './fixtures';

const fill = async (editor: { objects: () => Promise<{ fill: string | null }[]> }) =>
    (await editor.objects())[0]?.fill;

test('changing a color style changes objects on every page, also after a reload', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await page
        .getByRole('button', { name: /^Blue 500/ })
        .first()
        .click();
    await expect.poll(() => fill(editor)).toBe('#2b7fff');
    await editor.openDockTab('Styles');
    await page.getByRole('button', { name: 'From selection' }).first().click();
    await expect(
        page.getByRole('list', { name: 'Color styles' }).getByRole('listitem'),
    ).toHaveCount(1);

    await page.evaluate(async () => {
        const s = (key: string) =>
            window.__fateboard!.state(key) as (...a: unknown[]) => Promise<unknown>;
        await s('duplicatePage')(window.__fateboard!.state('currentPageId'));
    });
    await expect.poll(async () => (await editor.state<unknown[]>('pages')).length).toBe(2);
    await page.getByRole('button', { name: 'Color of Color 1' }).click();
    await page
        .getByRole('button', { name: /^Red 500/ })
        .first()
        .click();
    const red = '#fb2c36';
    await expect.poll(() => fill(editor)).toBe(red);

    await page.waitForTimeout(1500); // autosave
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect.poll(() => fill(editor)).toBe(red);
    await page.keyboard.press('PageUp'); // the first page, which was not open when the colour changed
    await expect.poll(() => fill(editor)).toBe(red);
    await editor.openDockTab('Styles');
    await expect(page.getByRole('button', { name: 'Color 1', exact: true })).toBeVisible();
});
