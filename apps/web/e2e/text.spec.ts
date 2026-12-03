import { test, expect, type Editor } from './fixtures';

test.describe('one text float for text, shapes and sticky notes', () => {
    test('text box: Font | Size | Style | Alignment, all apply', async ({ editor, page }) => {
        await editor.openPanel('Text');
        await page.getByRole('button', { name: /Add body text/ }).click(); // regular weight
        const float = editor.textFloat;
        await expect(float).toBeVisible();
        await expect(float.getByRole('combobox', { name: 'Font' })).toBeVisible();
        await expect(float.getByRole('spinbutton', { name: 'Font size' })).toBeVisible();
        await expect(float.getByRole('group', { name: 'Text style' })).toBeVisible();
        await expect(float.getByRole('radiogroup', { name: 'Text alignment' })).toBeVisible();

        const size = (await editor.objects()).at(-1)!.fontSize!;
        await float.getByRole('button', { name: 'Bigger text' }).click();
        await float.getByRole('button', { name: 'Bold' }).click();
        await float.getByRole('radio', { name: 'Align center' }).click();
        await expect
            .poll(async () => (await editor.objects()).at(-1))
            .toMatchObject({ fontSize: size + 1, textAlign: 'center' });
        await expect(float.getByRole('button', { name: 'Bold' })).toHaveAttribute(
            'aria-pressed',
            'true',
        );
    });

    test('sticky note gets the very same float and its text follows', async ({ editor }) => {
        await editor.addShape('Sticky Note');
        const float = editor.textFloat;
        await expect(float).toBeVisible();
        await expect(float.getByRole('spinbutton', { name: 'Font size' })).toBeVisible();
        const size = float.getByRole('spinbutton', { name: 'Font size' });
        await size.fill('40');
        await size.press('Enter');
        await float.getByRole('radio', { name: 'Align right' }).click();
        await expect
            .poll(async () => (await editor.objects()).at(-1))
            .toMatchObject({ isTextShape: true, fontSize: 40, textAlign: 'right' });
    });

    test('no second set of text tools in the header', async ({ editor, page }) => {
        await editor.openPanel('Text');
        await page.getByRole('button', { name: /Add a heading/ }).click();
        await expect(page.locator('header [aria-label="Font size"]')).toHaveCount(0);
    });
});

test.describe('Text tool: click the board to type (like Figma / Illustrator)', () => {
    const texts = async (editor: Editor) =>
        (await editor.objects()).filter((o) => o.type === 'textbox');

    test('picking Text adds nothing; a click types there; one undo takes the text back', async ({
        editor,
        page,
    }) => {
        await editor.openPanel('Text');
        expect(await editor.objects()).toHaveLength(0);
        expect(await editor.state('activeTool')).toBe('text');

        const box = await editor.settledCanvasBox();
        await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.4);
        await expect.poll(() => editor.state('activeTool')).toBe('select');
        await page.keyboard.type('Hello t');
        await expect.poll(async () => (await texts(editor))[0]?.text).toBe('Hello t');
        const left = await page.evaluate(() => {
            const c = window.__fateboard!.state('canvas') as { getObjects(): { left: number }[] };
            return c.getObjects()[0]!.left;
        });
        const pageWidth = await editor.state<number>('pageWidth');
        expect(Math.abs(left - pageWidth * 0.25)).toBeLessThan(6);
        await expect(page.getByRole('button', { name: 'Add a heading' })).toBeVisible(); // panel stays

        await editor.clickEmptyCanvas(); // finishes the typing, adds nothing
        await expect.poll(async () => (await texts(editor)).length).toBe(1);
        await page.waitForTimeout(250); // the history debounce
        await page.keyboard.press('ControlOrMeta+z');
        await expect.poll(async () => (await texts(editor)).length).toBe(0);
        await page.keyboard.press('ControlOrMeta+Shift+z');
        await expect.poll(async () => (await texts(editor))[0]?.text).toBe('Hello t');
    });

    test('T, then a drag sets the width; a text left empty goes away with no undo step', async ({
        editor,
        page,
    }) => {
        const box = await editor.settledCanvasBox();
        await page.keyboard.press('t');
        await expect.poll(() => editor.state('activeTool')).toBe('text');
        const at = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.3 };
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move(at.x + box.width * 0.5, at.y + 60, { steps: 4 });
        await page.mouse.up();
        await expect.poll(async () => (await texts(editor)).length).toBe(1);
        const pageWidth = await editor.state<number>('pageWidth');
        expect(Math.abs((await texts(editor))[0]!.width! - pageWidth * 0.5)).toBeLessThan(8);

        await editor.clickEmptyCanvas();
        await expect.poll(async () => (await texts(editor)).length).toBe(0);
        await page.waitForTimeout(250);
        expect(await editor.state('canUndo')).toBe(false);
        expect(await editor.state('_historyPaused')).toBe(0);
    });

    test('a click on a text with the tool edits it instead of adding another', async ({
        editor,
        page,
    }) => {
        const box = await editor.settledCanvasBox();
        const at = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.5 };
        await page.keyboard.press('t');
        await page.mouse.click(at.x, at.y);
        await page.keyboard.type('One');
        await editor.clickEmptyCanvas();
        await page.keyboard.press('t');
        await page.mouse.click(at.x + 4, at.y);
        await page.keyboard.press('End');
        await page.keyboard.type(' two');
        await expect
            .poll(async () => (await texts(editor)).map((t) => t.text))
            .toEqual(['One two']);
    });
});
