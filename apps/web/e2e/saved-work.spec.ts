/** Things people keep in this browser: My templates (whole pages) and saved macros. */
import { expect, test } from './fixtures';

test('a saved page comes back as a new page, also after a reload', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await editor.openDockTab('Templates');
    await page.getByRole('button', { name: 'Save this page' }).click();
    const card = page.getByRole('button', { name: 'Add Page 1' });
    await expect(card).toBeVisible();

    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await editor.openDockTab('Templates');
    await card.click();
    await expect.poll(async () => (await editor.state<unknown[]>('pages')).length).toBe(2);
    await expect.poll(async () => (await editor.objects()).length).toBe(1);
});

test('a macro is saved by name and loaded after a reload', async ({ editor, page }) => {
    await editor.openDockTab('Macro');
    await page.getByRole('combobox', { name: 'Add step' }).click();
    await page.getByRole('option', { name: 'Duplicate' }).click();
    await page.getByRole('textbox', { name: 'Macro name' }).fill('Double');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Load Double' })).toBeVisible();

    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await editor.openDockTab('Macro');
    await page.getByRole('button', { name: 'Load Double' }).click();
    await expect(
        page.getByRole('list', { name: 'Macro steps' }).getByText('Duplicate'),
    ).toBeVisible();
});
