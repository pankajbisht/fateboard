import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Graph editor and curved motion paths (ROADMAP F4 item 9b): a prop's curve from the Graph view, a path bent with
 * the handles on the board.
 */

type Key = { time: number; curves?: Record<string, { easing: string }>; path?: unknown };
const keys = (page: Page) =>
    page.evaluate(
        () =>
            Object.values(
                window.__fateboard!.state('tracks') as Record<string, { keyframes: Key[] }>,
            )[0]?.keyframes ?? [],
    );
const shown = (page: Page) =>
    page.evaluate(() => {
        const o = (
            window.__fateboard!.state('canvas') as {
                getObjects: () => { left: number; top: number }[];
            }
        ).getObjects()[0];
        return { left: o.left, top: o.top };
    });

test('the Graph view sets one prop to hold without touching the others', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    const dock = await editor.openTimeline();
    await dock.getByRole('button', { name: 'Slide from left', exact: true }).click();
    await expect.poll(() => editor.state('isPlaying')).toBe(false);
    await dock.getByRole('radio', { name: 'Graph', exact: true }).click();
    const graph = dock.getByRole('group', { name: /^Graph of X for/ });
    await expect(graph).toBeVisible();
    await graph
        .getByRole('button', { name: /^X .* at / })
        .first()
        .click();
    await dock.getByRole('button', { name: 'Hold', exact: true }).click();
    await expect
        .poll(async () => (await keys(page))[0].curves)
        .toEqual({ left: { easing: 'hold' } });

    // X now holds until the next key; opacity still fades (its curve is the key's own)
    await dock.getByRole('button', { name: 'Stop', exact: true }).click();
    const start = await shown(page);
    for (let i = 0; i < 6; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    expect((await shown(page)).left).toBe(start.left);
    const opacity = await page.evaluate(
        () =>
            (
                window.__fateboard!.state('canvas') as { getObjects: () => { opacity: number }[] }
            ).getObjects()[0].opacity,
    );
    expect(opacity).toBeGreaterThan(0);
});

test('Smooth path shows handles on the board; dragging one bends the path', async ({
    editor,
    page,
}) => {
    await editor.addShape('Rectangle');
    const dock = await editor.openTimeline();
    await dock.getByRole('button', { name: 'Slide from left', exact: true }).click();
    await expect.poll(() => editor.state('isPlaying')).toBe(false);
    await dock.getByRole('radio', { name: 'Pose', exact: true }).click();
    await dock.getByRole('button', { name: 'Smooth path' }).click();
    await expect.poll(() => editor.state('motionPath')).toBe(true);

    const handle = page.getByRole('button', { name: 'Path handle out of key 1' });
    await expect(handle).toBeVisible();
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 80, { steps: 4 });
    await page.mouse.up();
    await expect
        .poll(async () => ((await keys(page))[0].path as { out: number[] }).out[1])
        .toBeLessThan(-20);

    // halfway through the slide the rectangle is now above its straight line
    await dock.getByRole('button', { name: 'Stop', exact: true }).click();
    const rest = await shown(page);
    for (let i = 0; i < 10; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    expect((await shown(page)).top).toBeLessThan(rest.top - 5);
});
