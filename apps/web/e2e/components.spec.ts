/** Components with overrides on two pages, and auto layout (2026-12-03). */
import { expect, test } from './fixtures';

type Any = any;

test('a changed component reaches copies on other pages, which keep their own words', async ({
    editor,
    page,
}) => {
    // a button: box + word in one group
    const call = (key: string, ...args: unknown[]) =>
        page.evaluate(
            ([k, a]) =>
                (window.__fateboard!.state(k as string) as (...x: unknown[]) => unknown)(
                    ...(a as unknown[]),
                ) as Promise<unknown>,
            [key, args] as const,
        );
    await editor.addShape('Rectangle');
    await page.evaluate(() => {
        const canvas = window.__fateboard!.state('canvas') as Any;
        canvas
            .getObjects()[0]
            .clone()
            .then((o: Any) => {
                o.set({ left: canvas.getObjects()[0].left + 400, fill: '#00ff00' });
                canvas.add(o);
            });
    });
    await expect.poll(async () => (await editor.objects()).length).toBe(2);
    await page.keyboard.press('ControlOrMeta+a');
    await editor.openDockTab('Components');
    await page.getByRole('button', { name: 'From selection' }).click();
    const list = page.getByRole('list', { name: 'Components' });
    await expect(list.getByRole('listitem')).toHaveCount(1);
    expect(await editor.objects()).toHaveLength(1); // grouped

    // a copy with a color of its own on a second page
    await call('duplicatePage', await editor.state('currentPageId'));
    await expect.poll(async () => (await editor.state<unknown[]>('pages')).length).toBe(2);
    const open = async (index: number) => {
        const pages = await editor.state<{ id: string }[]>('pages');
        await call('switchPage', pages[index]!.id);
        await expect.poll(() => editor.state('currentPageId')).toBe(pages[index]!.id);
    };
    await open(1);
    const colors = () =>
        page.evaluate(() =>
            (window.__fateboard!.state('canvas') as Any)
                .getObjects()[0]
                .getObjects()
                .map((o: Any) => o.fill),
        );
    const paint = (index: number, fill: string) =>
        page.evaluate(
            ([i, color]) => {
                const canvas = window.__fateboard!.state('canvas') as Any;
                const group = canvas.getObjects()[0];
                group.getObjects()[i as number].set({ fill: color, dirty: true });
                group.set('dirty', true);
                canvas.setActiveObject(group);
                (window.__fateboard!.state('saveState') as Any)(true);
            },
            [index, fill] as const,
        );
    await paint(0, '#111111');
    await open(0);
    await expect.poll(async () => (await colors())[0]).not.toBe('#111111');

    // the first page's copy becomes the component
    await paint(1, '#ff00ff');
    await page.getByRole('button', { name: 'Update component' }).click();
    await open(1);
    await expect.poll(colors).toEqual(['#111111', '#ff00ff']);

    // back to the component's own look
    await page.evaluate(() => {
        const canvas = window.__fateboard!.state('canvas') as Any;
        canvas.setActiveObject(canvas.getObjects()[0]);
    });
    await page.getByRole('button', { name: 'Reset copy' }).click();
    await expect.poll(async () => (await colors())[0]).not.toBe('#111111');

    await list.getByRole('button', { name: 'Add Component 1' }).click();
    await expect.poll(async () => (await editor.objects()).length).toBe(2);

    await page.waitForTimeout(1500); // autosave
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect.poll(async () => (await editor.state<unknown[]>('componentDefs')).length).toBe(1);
});

test('auto layout keeps the gap when a part grows, and fits its background', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    await page.keyboard.press('ControlOrMeta+d');
    await expect.poll(async () => (await editor.objects()).length).toBe(2);
    await page.keyboard.press('ControlOrMeta+a');
    await editor.openDockTab('Components');
    await page.getByRole('switch', { name: 'Auto layout' }).click();
    await page.getByRole('switch', { name: 'Background' }).click();

    const boxes = () =>
        page.evaluate(() =>
            (window.__fateboard!.state('canvas') as Any)
                .getObjects()[0]
                .getObjects()
                .map((o: Any) => {
                    o.setCoords();
                    const b = o.getBoundingRect();
                    return { left: b.left, right: b.left + b.width };
                })
                .sort((a: Any, b: Any) => a.left - b.left),
        );
    const gap = async () => {
        const [frame, a, b] = await boxes();
        return [a.left - frame.left, b.left - a.right, frame.right - b.right].map(Math.round);
    };
    await expect.poll(gap).toEqual([16, 16, 16]);

    await page.evaluate(() => {
        const canvas = window.__fateboard!.state('canvas') as Any;
        canvas.getObjects()[0].getObjects()[1].set({ width: 500 });
        (window.__fateboard!.state('saveState') as Any)();
    });
    await expect.poll(gap).toEqual([16, 16, 16]);
    await page.getByRole('radio', { name: 'Column' }).click();
    await expect
        .poll(async () => {
            const [, a, b] = await boxes();
            return Math.abs(a.left + a.right - b.left - b.right) < 2; // centered over each other
        })
        .toBe(true);
});

test('dragging a part of an auto layout past the next one swaps them', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await page.keyboard.press('ControlOrMeta+d');
    await expect.poll(async () => (await editor.objects()).length).toBe(2);
    await page.evaluate(() => {
        const [a, b] = (window.__fateboard!.state('canvas') as Any).getObjects();
        a.set({ fill: '#ff0000' });
        b.set({ fill: '#0000ff', left: a.left + 400 });
    });
    await page.keyboard.press('ControlOrMeta+a');
    await editor.openDockTab('Components');
    await page.getByRole('switch', { name: 'Auto layout' }).click();

    /** Fills from left to right, and where each part's middle is on the screen. */
    const parts = () =>
        page.evaluate(() => {
            const canvas = window.__fateboard!.state('canvas') as Any;
            const rect = window.__fateboard!.pageRect()!;
            const k = rect.width / canvas.getWidth();
            return canvas
                .getObjects()[0]
                .getObjects()
                .map((o: Any) => {
                    const c = o.getCenterPoint();
                    return { fill: o.fill, x: rect.left + c.x * k, y: rect.top + c.y * k };
                })
                .sort((a: Any, b: Any) => a.x - b.x);
        }) as Promise<{ fill: string; x: number; y: number }[]>;
    const fills = async () => (await parts()).map((p) => p.fill);
    expect(await fills()).toEqual(['#ff0000', '#0000ff']);

    const [red, blue] = await parts();
    await page.mouse.dblclick(red!.x, red!.y); // into the group
    await page.mouse.move(red!.x, red!.y);
    await page.mouse.down();
    await page.mouse.move(blue!.x + 40, blue!.y, { steps: 10 });
    await page.mouse.up();
    await expect.poll(fills).toEqual(['#0000ff', '#ff0000']);
    const [first, second] = await parts();
    expect(Math.abs(second!.x - first!.x - (blue!.x - red!.x))).toBeLessThan(2); // even gap again
});
