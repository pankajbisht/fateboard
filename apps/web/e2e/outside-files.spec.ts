/** Pictures from outside the app: files dropped on the board (Ctrl+V: system-clipboard.spec.ts). */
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

test('a file dropped on the board lands under the pointer', async ({ editor, page }) => {
    const box = (await editor.canvas.boundingBox())!;
    const at = { x: box.x + box.width * 0.25, y: box.y + box.height * 0.3 };
    await page.evaluate(
        async ([make, p]) => {
            const blob = await (eval(`(${make})`) as () => Promise<Blob>)();
            const dt = new DataTransfer();
            dt.items.add(new File([blob], 'drop.png', { type: 'image/png' }));
            const init = {
                bubbles: true,
                cancelable: true,
                dataTransfer: dt,
                clientX: p.x,
                clientY: p.y,
            };
            const el = document.elementFromPoint(p.x, p.y)!;
            el.dispatchEvent(new DragEvent('dragover', init));
            el.dispatchEvent(new DragEvent('drop', init));
        },
        [makePng, at] as const,
    );
    await expect.poll(() => types(editor)).toEqual(['image']);
    const b = await page.evaluate(() => window.__fateboard!.bounds(0));
    const centre = (b.left + b.width / 2) / b.canvasWidth;
    expect(centre).toBeGreaterThan(0.2);
    expect(centre).toBeLessThan(0.3);
});

test('a .fateboard dropped on the editor opens after asking (desktop D3: drag a file onto the window)', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    const project = await page.evaluate(() =>
        JSON.stringify(
            (window.__fateboard!.state('captureProject') as (o: object) => unknown)({
                thumbnail: false,
            }),
        ),
    );
    await editor.addShape('Circle');

    await page.evaluate((json) => {
        const dt = new DataTransfer();
        dt.items.add(new File([json], 'board.fateboard', { type: 'application/octet-stream' }));
        const init = { bubbles: true, cancelable: true, dataTransfer: dt };
        document.body.dispatchEvent(new DragEvent('dragover', init));
        document.body.dispatchEvent(new DragEvent('drop', init));
    }, project);
    await page
        .getByRole('alertdialog', { name: 'Open this project?' })
        .getByRole('button', { name: 'Open project' })
        .click();
    await expect.poll(() => types(editor)).toEqual(['rect']);
});
