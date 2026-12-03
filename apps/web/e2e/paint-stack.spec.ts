/** Fill & Shadow: conic fills, gradient strokes, extra fills and strokes, inner shadow (2026-12-03). */
import { expect, test } from './fixtures';

const active = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
        const o = (window.__fateboard!.state('canvas') as any).getActiveObject();
        const part = o.getObjects?.()[0] ?? o;
        return {
            fill: part.fill?.type ?? part.fill,
            stroke: part.stroke?.type ?? part.stroke,
            stack: part.paintStack ?? null,
        };
    });

test('several fills and strokes, inner shadow, conic fill and gradient stroke, with undo and reload', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await editor.openDockTab('Fill & Shadow');

    await page.getByRole('radio', { name: 'Conic' }).click();
    expect((await active(page)).fill).toBe('conic');

    await page.getByRole('combobox', { name: 'Stroke type' }).click();
    await page.getByRole('option', { name: 'Linear gradient' }).click();
    expect((await active(page)).stroke).toBe('linear');

    await page.getByRole('button', { name: 'Add fill layer' }).click();
    await page.getByRole('button', { name: 'Add stroke layer' }).click();
    await page.getByRole('button', { name: 'Add stroke layer' }).click();
    await page.getByRole('switch', { name: 'Inner shadow' }).click();
    const { stack } = await active(page);
    expect(stack.fills).toHaveLength(1);
    expect(stack.strokes).toHaveLength(2);
    expect(stack.strokes[1].width).toBeGreaterThan(stack.strokes[0].width);
    expect(stack.inner).not.toBeNull();

    // hide and delete a layer
    await page.getByRole('button', { name: 'Hide Extra fill 1' }).click();
    expect((await active(page)).stack.fills[0].hidden).toBe(true);
    // history groups edits made within 150 ms: wait until this one is its own step
    await expect
        .poll(() =>
            page.evaluate(() =>
                (window.__fateboard!.state('undoStack') as string[])
                    .at(-1)
                    ?.includes('"hidden":true'),
            ),
        )
        .toBe(true);
    await page.getByRole('button', { name: 'Delete Extra stroke 2' }).click();
    expect((await active(page)).stack.strokes).toHaveLength(1);

    // one undo brings the stroke back (undo reloads the page: read the only object)
    await page.keyboard.press('ControlOrMeta+z');
    const strokes = () =>
        page.evaluate(() => {
            const o = (window.__fateboard!.state('canvas') as any).getObjects()[0];
            return (o?.getObjects?.()[0] ?? o)?.paintStack?.strokes.length;
        });
    await expect.poll(strokes).toBe(2);

    // the SVG holds every paint: conic as a pattern, the inner shadow as a filter
    const svg = await page.evaluate(() => (window.__fateboard!.state('canvas') as any).toSVG());
    expect(svg).toContain('<pattern id="SVGID_');
    expect(svg).toContain('operator="out"');
});
