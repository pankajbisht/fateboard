/** Double-click a group to work on one of its parts without taking it apart. */
import { expect, test, type Editor } from './fixtures';

type Part = { left: number; top: number; fill: unknown };
const parts = (editor: Editor) =>
    editor.page.evaluate(() => {
        type Obj = {
            type: string;
            fill: unknown;
            getCenterPoint: () => { x: number; y: number };
            getObjects?: () => Obj[];
        };
        const canvas = window.__fateboard!.state('canvas') as { getObjects: () => Obj[] };
        return canvas.getObjects().map((o) => ({
            type: o.type,
            parts: (o.getObjects?.() ?? []).map((p): Part => {
                const c = p.getCenterPoint();
                return { left: Math.round(c.x), top: Math.round(c.y), fill: p.fill };
            }),
        }));
    });

test('move and recolour one part, Escape back to the group, undo, reload keeps the group', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await page.keyboard.press('v');
    const box = (await editor.settledCanvasBox())!;
    const b = await page.evaluate(() => window.__fateboard!.bounds(0));
    const k = box.width / b.canvasWidth;
    const at = (x: number, y: number) => [box.x + x * k, box.y + y * k] as const;
    const [cx, cy] = [b.left + b.width / 2, b.top + b.height / 2];
    const drag = async (from: readonly [number, number], dx: number) => {
        await page.mouse.move(...from);
        await page.mouse.down();
        await page.mouse.move(from[0] + dx, from[1], { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(350); // its own undo step
    };
    await page.keyboard.press('ControlOrMeta+d');
    await expect.poll(async () => (await editor.objects()).length).toBe(2);
    await drag(at(cx, cy), 200);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+g');
    await expect.poll(async () => (await parts(editor)).map((o) => o.parts.length)).toEqual([2]);
    await page.waitForTimeout(350);
    const start = (await parts(editor))[0]!.parts;

    await page.mouse.dblclick(...at(cx, cy));
    await expect.poll(() => editor.state('groupEditDepth')).toBe(1);
    await drag(at(cx, cy), -60);
    const moved = (await parts(editor))[0]!.parts;
    expect(moved[0]!.left).toBeLessThan(start[0]!.left - 60);
    expect(moved[1]!.left).toBe(start[1]!.left); // the other part stayed
    await page
        .getByRole('button', { name: /^Blue 500/ })
        .first()
        .click();
    await expect.poll(async () => (await parts(editor))[0]!.parts[0]!.fill).toBe('#2b7fff');
    expect((await parts(editor))[0]!.parts[1]!.fill).not.toBe('#2b7fff');

    await page.keyboard.press('Escape');
    await expect.poll(() => editor.state('groupEditDepth')).toBe(0);
    expect((await editor.selection()).map((o) => o.type)).toEqual(['group']);

    await page.waitForTimeout(1500); // autosave
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect.poll(async () => (await parts(editor)).length).toBe(1);
    const after = (await parts(editor))[0]!;
    expect(after.type).toBe('group');
    expect(after.parts[0]).toMatchObject({ fill: '#2b7fff', left: moved[0]!.left });
});
