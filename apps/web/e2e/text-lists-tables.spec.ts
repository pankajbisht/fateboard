import type { Page } from '@playwright/test';
import { test, expect, type Editor } from './fixtures';

const textOf = async (editor: Editor) =>
    (await editor.objects()).filter((o) => o.type === 'textbox').at(-1)?.text;

/** Every cell's words of the last table, row by row. */
const cells = (page: Page) =>
    page.evaluate(() => {
        type Obj = {
            tableData?: { cols: number[] };
            getObjects?: () => { text?: string; opacity: number }[];
        };
        const c = window.__fateboard!.state('canvas') as { getObjects(): Obj[] };
        const t = c.getObjects().findLast((o) => o.tableData);
        if (!t) return null;
        const n = t.tableData!.cols.length;
        const texts = t.getObjects!()
            .filter((o) => o.text !== undefined && o.opacity > 0)
            .map((o) => o.text!);
        return Array.from({ length: texts.length / n }, (_, r) => texts.slice(r * n, (r + 1) * n));
    });

/** Screen position of a point on the page: the Fabric element can be larger than the page it shows. */
const onScreen = async (editor: Editor, p: { x: number; y: number }) => {
    const box = await editor.settledCanvasBox();
    const k = box.width / (await editor.state<number>('pageWidth'));
    return { x: box.x + p.x * k, y: box.y + p.y * k, k };
};

/** Screen position of a cell of the last table. */
const cellPoint = async (editor: Editor, page: Page, row: number, col: number) => {
    const p = await page.evaluate(
        ([r, c]) => {
            type Obj = {
                tableData?: { cols: number[] };
                getObjects: () => { calcTransformMatrix(): number[] }[];
            };
            const canvas = window.__fateboard!.state('canvas') as { getObjects(): Obj[] };
            const t = canvas.getObjects().findLast((o) => o.tableData)!;
            const m = t.getObjects()[r! * t.tableData!.cols.length + c!]!.calcTransformMatrix();
            return { x: m[4]!, y: m[5]! };
        },
        [row, col],
    );
    return onScreen(editor, p);
};

test.describe('lists', () => {
    test('typing: "- " starts a list, Enter goes on, Tab indents, two Enters end it', async ({
        editor,
        page,
    }) => {
        const box = await editor.settledCanvasBox();
        await page.keyboard.press('t');
        await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.3);
        await page.keyboard.type('- one');
        await page.keyboard.press('Enter');
        await page.keyboard.type('two');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await page.keyboard.type('x');
        await page.keyboard.press('Backspace');
        await page.keyboard.press('Enter'); // an empty item: one level out
        await page.keyboard.press('Enter'); // again: the list ends
        await page.keyboard.type('end');
        await expect.poll(() => textOf(editor)).toBe('• one\n    ◦ two\nend');
    });

    test('the panel makes a checklist; a click on a box ticks it without typing in the text', async ({
        editor,
        page,
    }) => {
        await editor.openPanel('Text');
        await page.getByRole('button', { name: /Add body text/ }).click();
        await page.keyboard.type('Milk');
        await page.keyboard.press('Enter');
        await page.keyboard.type('Eggs');
        await editor.clickEmptyCanvas();
        const text = await page.evaluate(() => {
            const c = window.__fateboard!.state('canvas') as {
                getObjects(): { left: number; top: number; width: number; height: number }[];
            };
            const o = c.getObjects().at(-1)!; // centred origin: the middle of the second line
            return { x: o.left - o.width / 2, y: o.top + o.height / 4 };
        });
        const at = await onScreen(editor, text);
        await page.mouse.click(at.x + 20, at.y);
        await page.getByRole('button', { name: 'Checklist' }).click();
        await expect.poll(() => textOf(editor)).toBe('☐ Milk\n☐ Eggs');

        await page.mouse.click(at.x + 6, at.y);
        await expect.poll(() => textOf(editor)).toBe('☐ Milk\n☑ Eggs');
        await page.keyboard.type('zzz'); // not typing: nothing lands in the text
        expect(await textOf(editor)).toBe('☐ Milk\n☑ Eggs');
    });

    test('a sticky note takes the same list keys', async ({ editor, page }) => {
        await editor.addShape('Sticky Note');
        const box = await editor.settledCanvasBox();
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        const field = page.getByRole('textbox', { name: 'Shape text' });
        await field.press('ControlOrMeta+a');
        await page.keyboard.type('1. a');
        await page.keyboard.press('Enter');
        await page.keyboard.type('b');
        await expect(field).toHaveValue('1. a\n2. b');
    });
});

test.describe('tables', () => {
    test('type in cells with Tab, add a row with the last Tab, undo, and find it after a reload', async ({
        editor,
        page,
    }) => {
        await editor.openPanel('Text');
        await page.getByRole('button', { name: 'Add a table' }).click();
        await expect(page.getByRole('spinbutton', { name: 'Columns' })).toHaveValue('3');
        await page.getByRole('spinbutton', { name: 'Columns' }).fill('2');
        await page.getByRole('spinbutton', { name: 'Columns' }).press('Enter');
        await page.getByRole('spinbutton', { name: 'Rows' }).fill('2');
        await page.getByRole('spinbutton', { name: 'Rows' }).press('Enter');
        await expect
            .poll(() => cells(page))
            .toEqual([
                ['', ''],
                ['', ''],
            ]);

        const first = await cellPoint(editor, page, 0, 0);
        await page.mouse.dblclick(first.x, first.y);
        await expect(page.getByRole('textbox', { name: 'Table cell' })).toBeFocused();
        for (const word of ['Name', 'Price', 'Tea', '3']) {
            await page.keyboard.type(word);
            await page.keyboard.press('Tab');
        }
        await page.waitForTimeout(250); // the history debounce: the next words are their own step
        await page.keyboard.type('Cake');
        await page.keyboard.press('Escape');
        const full = [
            ['Name', 'Price'],
            ['Tea', '3'],
            ['Cake', ''],
        ];
        await expect.poll(() => cells(page)).toEqual(full);
        await page.screenshot({ path: test.info().outputPath('table.png') });

        await page.waitForTimeout(250); // the history debounce
        await page.keyboard.press('ControlOrMeta+z');
        await expect
            .poll(async () => (await cells(page))?.slice(1))
            .toEqual([
                ['Tea', '3'],
                ['', ''],
            ]);
        await page.keyboard.press('ControlOrMeta+Shift+z');
        await expect.poll(() => cells(page)).toEqual(full);

        await page.waitForTimeout(1500); // autosave
        await page.reload();
        await page.waitForFunction(() => !!window.__fateboard?.ready());
        await expect.poll(() => cells(page)).toEqual(full);
    });

    test('a chosen cell: insert and delete around it, its own style', async ({ editor, page }) => {
        await editor.openPanel('Text');
        await page.getByRole('button', { name: 'Add a table' }).click();
        const at = await cellPoint(editor, page, 1, 1);
        await page.mouse.click(at.x, at.y);
        await expect(page.getByText('Row 2, column 2')).toBeVisible();
        await page.getByRole('button', { name: 'Insert row below' }).click();
        await expect(page.getByRole('spinbutton', { name: 'Rows' })).toHaveValue('4');
        await page.getByRole('button', { name: 'Delete column' }).click();
        await expect(page.getByRole('spinbutton', { name: 'Columns' })).toHaveValue('2');
        await expect(editor.textFloat).toBeVisible();
        await page.screenshot({ path: test.info().outputPath('cell.png') });
    });

    test('the Text tool types in the clicked cell; a resized table keeps its font size', async ({
        editor,
        page,
    }) => {
        await editor.openPanel('Text');
        await page.getByRole('button', { name: 'Add a table' }).click();
        await editor.clickEmptyCanvas();
        await page.keyboard.press('t');
        const at = await cellPoint(editor, page, 2, 0);
        await page.mouse.click(at.x, at.y);
        await page.keyboard.type('Here');
        await page.keyboard.press('Escape');
        await expect.poll(async () => (await cells(page))?.[2]?.[0]).toBe('Here');

        const look = async () => {
            const t = await page.evaluate(() => {
                const c = window.__fateboard!.state('canvas') as {
                    getActiveObject(): {
                        scaleX: number;
                        width: number;
                        getCenterPoint(): { x: number; y: number };
                        getObjects(): { fontSize?: number; scaleX: number }[];
                    };
                };
                const o = c.getActiveObject();
                const cell = o.getObjects().at(-1)!;
                const mid = o.getCenterPoint();
                return {
                    scale: o.scaleX * cell.scaleX,
                    font: cell.fontSize,
                    width: o.width,
                    edge: { x: mid.x + (o.width * o.scaleX) / 2, y: mid.y },
                };
            });
            return { ...t, ...(await onScreen(editor, t.edge)) };
        };
        const before = await look();
        await page.mouse.move(before.x, before.y);
        await page.mouse.down();
        await page.mouse.move(before.x + 100, before.y, { steps: 5 });
        await page.screenshot({ path: test.info().outputPath('resizing.png') });
        await page.mouse.up();
        await expect.poll(async () => (await look()).width).toBeGreaterThan(before.width * 1.1);
        const after = await look();
        expect(after.scale).toBeCloseTo(1);
        expect(after.font).toBe(before.font);
    });
});
