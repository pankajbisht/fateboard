import { test, expect } from './fixtures';

/** Manga kit v2 (ROADMAP F9, 2026-12-01). */
test('a speech balloon tail drags to a new tip', async ({ editor, page }) => {
    await editor.addShape('Speech');
    const before = await page.evaluate(() => window.__fateboard!.bounds(0));
    const box = await editor.settledCanvasBox();
    const k = box.width / before.canvasWidth;
    // the catalog tip: 14 % across, at the bottom of the balloon
    const tip = {
        x: box.x + (before.left + before.width * 0.14) * k,
        y: box.y + (before.top + before.height) * k,
    };
    await page.mouse.move(tip.x, tip.y);
    await page.mouse.down();
    await page.mouse.move(tip.x - 30, tip.y + 90, { steps: 6 });
    await page.mouse.up();

    const after = await page.evaluate(() => window.__fateboard!.bounds(0));
    expect(after.height).toBeGreaterThan(before.height + 30);
    // the body stays: its top edge does not move
    expect(Math.abs(after.top - before.top)).toBeLessThan(2);
});

type Canvas = {
    getObjects: () => Record<string, unknown>[];
    getActiveObject: () => Record<string, unknown> | undefined;
    setActiveObject: (o: unknown) => void;
    fire: (name: string, data: unknown) => void;
};

test('a panel splits along a slanted cut into polygon panels', async ({ editor, page }) => {
    await editor.openPanel('Comic');
    await page.getByRole('button', { name: 'Panel layout 2 columns' }).click();
    await page.evaluate(() => {
        const c = window.__fateboard!.state('canvas') as Canvas;
        const frame = c.getObjects().find((o) => o.comicPanel);
        c.setActiveObject(frame);
        c.fire('selection:created', { selected: [frame] });
    });
    await page.getByRole('slider', { name: 'Cut angle' }).fill('40');
    await page.getByRole('button', { name: 'Split top / bottom' }).click();
    const frames = await page.evaluate(() =>
        (window.__fateboard!.state('canvas') as Canvas)
            .getObjects()
            .filter((o) => o.comicPanel)
            .map((o) => Array.isArray(o.points)),
    );
    expect(frames).toHaveLength(3);
    expect(frames.filter(Boolean)).toHaveLength(2);
});

test('balloon text turns vertical, first line on the right', async ({ editor, page }) => {
    await editor.addShape('Speech');
    await page.evaluate(() => {
        const g = (window.__fateboard!.state('canvas') as Canvas).getActiveObject() as {
            __text: { set: (o: unknown) => void };
        };
        g.__text.set({ text: 'あいう\nえお' });
    });
    await editor.openPanel('Comic');
    await page.getByRole('button', { name: 'Vertical', exact: true }).click();
    await expect
        .poll(() => editor.objects().then((o) => o[0]?.text))
        .toBe('えあ\nおい\n　う');
    await page.getByRole('button', { name: 'Horizontal', exact: true }).click();
    await expect.poll(() => editor.objects().then((o) => o[0]?.text)).toBe('あいう\nえお');
});

test('a gradient tone fills the shape once and fades', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await editor.openPanel('Comic');
    await page.getByRole('slider', { name: 'Gradient' }).fill('60');
    await page.getByRole('button', { name: 'Apply tone' }).click();
    const fill = await page.evaluate(() => {
        const o = (window.__fateboard!.state('canvas') as Canvas).getObjects()[0] as {
            fill: { repeat?: string };
            toneParams?: { fade: number };
        };
        return { repeat: o.fill.repeat, fade: o.toneParams?.fade };
    });
    expect(fill).toEqual({ repeat: 'no-repeat', fade: 0.6 });
});
