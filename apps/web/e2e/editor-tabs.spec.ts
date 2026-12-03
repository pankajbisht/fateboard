/**
 * BUG-163: two editor tabs both autosaved the same board, so the last one to save silently replaced
 * the other's work. Now one tab at a time saves: a new tab takes over after the old one saved its
 * last change, and the old one says so until "Use here" takes the board back.
 */
import { Editor, expect, test } from './fixtures';

const TAKEN = { name: 'Fateboard is open in another tab' };

test('a second tab takes over with the newest board; "Use here" takes it back', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle'); // no wait for the autosave: the hand-over saves it

    const second = new Editor(await page.context().newPage());
    await second.open();
    await expect(page.getByRole('alertdialog', TAKEN)).toBeVisible();
    await expect.poll(async () => (await second.objects()).map((o) => o.type)).toEqual(['rect']);

    await second.addShape('Circle');
    await page.getByRole('button', { name: 'Use here' }).click();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect
        .poll(async () => (await editor.objects()).map((o) => o.type).sort())
        .toEqual(['circle', 'rect']);
    await expect(second.page.getByRole('alertdialog', TAKEN)).toBeVisible();
    await expect(page.getByRole('alertdialog', TAKEN)).toBeHidden();
});
