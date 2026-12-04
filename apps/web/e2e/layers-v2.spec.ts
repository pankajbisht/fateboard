import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/** Layers v2 (ROADMAP F11, 2026-12-01): masks, lock transparency, layer thumbnails. */
type O = Record<string, unknown> & { set: (o: object) => void; setCoords: () => void };
type FCanvas = {
    getObjects: () => O[];
    getActiveObject: () => O;
    viewportTransform: number[];
    renderAll: () => void;
    getContext: () => CanvasRenderingContext2D;
};

const pixelAt = (page: Page, x: number, y: number) =>
    page.evaluate(
        ([sx, sy]) => {
            const c = window.__fateboard!.state('canvas') as FCanvas;
            c.renderAll();
            const v = c.viewportTransform;
            const t = c.getContext().getTransform(); // the board window (BUG-234)
            const px = Math.round((sx * v[0] + v[4]) * t.a + t.e);
            const py = Math.round((sy * v[3] + v[5]) * t.d + t.f);
            return Array.from(c.getContext().getImageData(px, py, 1, 1).data).slice(0, 3);
        },
        [x, y],
    );

/** Put the selected shape at a box with a colour. */
const place = (page: Page, box: [number, number, number, number], fill: string) =>
    page.evaluate(
        ([b, f]) => {
            const o = (window.__fateboard!.state('canvas') as FCanvas).getActiveObject();
            const [left, top, width, height] = b as number[];
            o.set({
                originX: 'left',
                originY: 'top',
                left,
                top,
                width,
                height,
                scaleX: 1,
                scaleY: 1,
                fill: f,
                strokeWidth: 0,
            });
            o.setCoords();
        },
        [box, fill] as const,
    );

const layerId = (page: Page) =>
    page.evaluate(() => (window.__fateboard!.state('pageLayers') as { id: string }[])[0].id);

test('a painted mask hides its layer there, and only there', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await place(page, [0, 0, 400, 300], '#ff0000');
    const id = await layerId(page);
    await page.evaluate(
        (l) => (window.__fateboard!.state('setMaskEditing') as (i: string) => void)(l),
        id,
    );
    await editor.addShape('Rectangle');
    await place(page, [0, 0, 100, 100], '#000000');
    const flags = await page.evaluate(() =>
        (window.__fateboard!.state('canvas') as FCanvas).getObjects().map((o) => !!o.layerMask),
    );
    expect(flags).toEqual([false, true]);
    await page.evaluate(() =>
        (window.__fateboard!.state('setMaskEditing') as (i: null) => void)(null),
    );
    await expect.poll(() => pixelAt(page, 50, 50)).not.toEqual([255, 0, 0]); // masked
    await expect.poll(() => pixelAt(page, 250, 200)).toEqual([255, 0, 0]); // still shown
});

test('lock transparency paints new strokes over the layer only', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    const id = await layerId(page);
    await page.evaluate(
        (l) =>
            (window.__fateboard!.state('updatePageLayer') as (i: string, p: object) => void)(l, {
                alphaLock: true,
            }),
        id,
    );
    await editor.addShape('Circle');
    const ops = await page.evaluate(() =>
        (window.__fateboard!.state('canvas') as FCanvas)
            .getObjects()
            .map((o) => o.globalCompositeOperation),
    );
    expect(ops).toEqual(['source-over', 'source-atop']);
    await editor.openDockTab('Layers');
    await expect(page.locator('li canvas[aria-hidden]').first()).toBeVisible();
});
