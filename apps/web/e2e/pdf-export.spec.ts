import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { test, expect } from './fixtures';

/** Export > PDF (ROADMAP F6, 2026-12-01): one PDF page per board page, the open page comes back. */
test('Export PDF downloads every page and returns to the open page', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await editor.openDockTab('Pages');
    await page.getByRole('button', { name: 'Add page' }).click();
    await editor.addShape('Circle');
    const open = await editor.state('currentPageId');

    await editor.openDockTab('Export');
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export PDF' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('fateboard.pdf');
    const text = readFileSync(await download.path()).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    await expect.poll(() => editor.state('currentPageId')).toBe(open);
});

/** Vector PDF (2026-12-03): the streams are deflated, so the test opens them. */
const streams = (pdf: Buffer) => {
    const out: string[] = [];
    for (let at = pdf.indexOf('stream\n'); at >= 0; at = pdf.indexOf('stream\n', at + 1)) {
        if (pdf.subarray(at - 3, at).toString() === 'end') continue;
        try {
            out.push(inflateSync(pdf.subarray(at + 7)).toString('latin1'));
        } catch {
            // a JPEG
        }
    }
    return out.join('\n');
};

test('a vector PDF draws shapes and searchable letters, and leaves the board as it was', async ({
    editor,
    page,
}) => {
    await editor.addShape('Sticky Note'); // a shape with words in it
    const word = 'Sharp';
    const note = await page.evaluate(() => {
        const b = window.__fateboard!.bounds(0);
        const r = window.__fateboard!.pageRect()!;
        const k = r.width / b.canvasWidth;
        return { x: r.left + (b.left + b.width / 2) * k, y: r.top + (b.top + b.height / 2) * k };
    });
    // open the note's own text field and wait for it (the `t` key + click raced the editor on CI Firefox)
    await page.mouse.dblclick(note.x, note.y);
    const field = page.getByRole('textbox', { name: 'Shape text' });
    await expect(field).toBeFocused();
    await field.fill(word);
    await field.press('Escape');
    await expect
        .poll(async () => (await editor.objects())[0])
        .toMatchObject({ isTextShape: true, text: word });
    const state = () =>
        page.evaluate(() => {
            const c = window.__fateboard!.state('canvas') as any;
            return JSON.stringify([c.toObject(), c.viewportTransform, c.skipOffscreen]);
        });
    await editor.openDockTab('Export');
    await page.getByRole('combobox', { name: 'PDF quality' }).click();
    await page.getByRole('option', { name: /Vector/ }).click();
    const before = await state();
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export PDF' }).click(),
    ]);
    const pdf = readFileSync(await download.path());
    const drawn = streams(pdf);
    expect(drawn).toContain(`<${Buffer.from(word).toString('hex')}`); // invisible, to search
    expect(drawn).toContain(' Tj');
    expect(drawn).toMatch(/\nf\*\n/); // the letters
    expect(await state()).toBe(before);
});
