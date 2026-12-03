/** Shapes › Connectors: a label on a connector, and Arrange diagram. */
import { expect, test, type Editor } from './fixtures';

const boxes = async (editor: Editor) => {
    const n = (await editor.objects()).length;
    const out = [];
    for (let i = 0; i < n; i++)
        out.push(await editor.page.evaluate((k) => window.__fateboard!.bounds(k), i));
    return out;
};

test('label a connector, then arrange the shapes it joins (one undo step)', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await editor.addShape('Circle');
    await page.keyboard.press('ControlOrMeta+a');
    await editor.openPanel('Shapes');
    await page
        .getByRole('tab', { name: 'Connectors' })
        .or(page.getByRole('radio', { name: 'Connectors' }))
        .click();
    await page
        .getByRole('button', { name: /Straight|Simple/ })
        .first()
        .click();
    await expect.poll(async () => (await editor.objects()).length).toBe(3);

    await page.getByRole('textbox', { name: 'Connector label' }).fill('Yes');
    await expect.poll(async () => (await editor.objects()).map((o) => o.text)).toContain('Yes');

    const before = await boxes(editor);
    await page.getByRole('button', { name: 'Top to bottom' }).click();
    await expect
        .poll(async () => {
            const [a, b] = await boxes(editor);
            if (!a || !b) return false; // an undo or a load is rebuilding the board
            return (
                Math.abs(a!.top - b!.top) > 80 &&
                Math.abs(a!.left + a!.width / 2 - b!.left - b!.width / 2) < 2
            );
        })
        .toBe(true);
    const [a, b, , label] = await boxes(editor);
    const middle =
        (Math.min(a!.top + a!.height, b!.top + b!.height) + Math.max(a!.top, b!.top)) / 2;
    expect(Math.abs(label!.top + label!.height / 2 - middle)).toBeLessThan(6);

    await page.waitForTimeout(500); // past the undo coalescing window
    await page.keyboard.press('ControlOrMeta+z');
    await expect
        .poll(async () => (await boxes(editor))[0]?.top ?? NaN)
        .toBeCloseTo(before[0]!.top, 0);
});

test('a pasted diagram is joined to itself: moving a copy leaves the original alone', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await editor.addShape('Circle');
    await page.keyboard.press('ControlOrMeta+a');
    await editor.openPanel('Shapes');
    await page
        .getByRole('tab', { name: 'Connectors' })
        .or(page.getByRole('radio', { name: 'Connectors' }))
        .click();
    await page
        .getByRole('button', { name: /Straight|Simple/ })
        .first()
        .click();
    await page.getByRole('button', { name: 'Left to right' }).click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await editor.objects()).length).toBe(6);
    const ends = await page.evaluate(() => {
        type Joined = {
            shapeId?: string;
            connectorData?: { from: { id: string }; to: { id: string } };
        };
        const canvas = window.__fateboard!.state('canvas') as { getObjects: () => Joined[] };
        const all = canvas.getObjects();
        return all
            .filter((o) => o.connectorData)
            .map((c) =>
                [c.connectorData!.from.id, c.connectorData!.to.id].map((id) =>
                    all.findIndex((o) => o.shapeId === id),
                ),
            );
    });
    expect(ends).toEqual([
        [0, 1],
        [3, 4],
    ]);
});
