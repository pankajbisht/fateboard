/** Text panel: own fonts, find and replace, text on a path. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

test('find and replace on the page, one undo step', async ({ editor, page }) => {
    await editor.openPanel('Text');
    await page
        .getByRole('button', { name: 'Add a heading' })
        .or(page.getByRole('button', { name: /heading/i }))
        .first()
        .click();
    const first = (await editor.objects())[0]!.text!;
    const word = first.split(' ').at(-1)!;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Find and replace' }).click();
    await page.getByRole('textbox', { name: 'Find', exact: true }).fill(word);
    await expect(page.getByText('1 match on this page')).toBeVisible();
    await page.getByRole('textbox', { name: 'Replace with' }).fill('Fate');
    await page.getByRole('button', { name: 'Replace all' }).click();
    await expect
        .poll(async () => (await editor.objects())[0]?.text)
        .toBe(first.replace(word, 'Fate'));
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await expect.poll(async () => (await editor.objects())[0]?.text).toBe(first);
});

test('text runs along a circle and goes straight again', async ({ editor, page }) => {
    await editor.addShape('Circle');
    await editor.openPanel('Text');
    await page
        .getByRole('button', { name: /heading/i })
        .first()
        .click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    await page.keyboard.press('ControlOrMeta+a');
    await editor.openPanel('Text');
    await page.getByRole('button', { name: 'Text on a path' }).click();
    await page.getByRole('button', { name: 'Put text on the path' }).click();
    const onPath = () =>
        page.evaluate(() => {
            const canvas = window.__fateboard!.state('canvas') as {
                getObjects: () => { path?: unknown; text?: string }[];
            };
            return canvas.getObjects().filter((o) => o.text && o.path).length;
        });
    await expect.poll(onPath).toBe(1);
    expect((await editor.objects()).map((o) => o.type)).toHaveLength(2);
    await page.getByRole('button', { name: 'Make it straight' }).click();
    await expect.poll(onPath).toBe(0);
});

test('an own font file is added, used and still there after a reload', async ({ editor, page }) => {
    const dir = 'node_modules/@fontsource/pacifico/files';
    const name = readdirSync(dir).find((f) => /latin-400-normal\.woff2$/.test(f))!;
    await editor.openPanel('Text');
    await page
        .getByRole('button', { name: /heading/i })
        .first()
        .click();
    await page.keyboard.press('Escape');
    await page.getByTestId('font-file').setInputFiles({
        name: 'Brand Script.woff2',
        mimeType: 'font/woff2',
        buffer: readFileSync(`${dir}/${name}`),
    });
    const family = () =>
        page.evaluate(() => {
            const canvas = window.__fateboard!.state('canvas') as {
                getObjects: () => { fontFamily?: string }[];
            };
            return canvas.getObjects()[0]?.fontFamily;
        });
    await expect.poll(family).toBe('Brand Script');
    await page.waitForTimeout(1500); // autosave
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect
        .poll(() =>
            page.evaluate(
                () =>
                    document.fonts.check('20px "Brand Script"') &&
                    [...document.fonts].some((f) => f.family.includes('Brand Script')),
            ),
        )
        .toBe(true);
    await expect.poll(family).toBe('Brand Script');
});
