/** Chromium only (playwright.config): the one engine that lets a test fill the system clipboard. */
import { expect, test } from './fixtures';

/** A 40 × 20 red PNG made in the page (a real decodable file). */
const makePng = `async () => {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 20;
    const x = c.getContext('2d');
    x.fillStyle = 'red'; x.fillRect(0, 0, 40, 20);
    return new Promise((r) => c.toBlob(r, 'image/png'));
}`;

const types = async (editor: { objects: () => Promise<{ type: string }[]> }) =>
    (await editor.objects()).map((o) => o.type.toLowerCase());

test('Ctrl+V takes whichever copy is newer: the board object or an outside picture', async ({
    editor,
    page,
    context,
}) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const copyOutside = () =>
        page.evaluate(async (make) => {
            const blob = await (eval(`(${make})`) as () => Promise<Blob>)();
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        }, makePng);

    await copyOutside();
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => types(editor)).toEqual(['image']);

    await editor.addShape('Rectangle');
    await page.keyboard.press('ControlOrMeta+c');
    await expect
        .poll(() => page.evaluate(async () => (await navigator.clipboard.read())[0]!.types))
        .toEqual(['text/html']); // the board's mark replaced the picture
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => types(editor)).toEqual(['image', 'rect', 'rect']);

    await copyOutside();
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => types(editor)).toEqual(['image', 'rect', 'rect', 'image']);
});
