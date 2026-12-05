import { test, expect, type Editor } from './fixtures';
import type { Locator, Page } from '@playwright/test';

/**
 * Pose-to-pose (owner request 2026-12-04, docs/ROADMAP.md F4 item 9): block key poses with the stepped preview,
 * add breakdowns between them, and keep the key roles across a reload.
 */

type Key = { time: number; kind?: string; props: Record<string, number> };
const keys = (page: Page) =>
    page.evaluate(() =>
        (
            Object.values(
                window.__fateboard!.state('tracks') as Record<string, { keyframes: Key[] }>,
            )[0]?.keyframes ?? []
        ).map((k) => ({ time: k.time, kind: k.kind ?? 'key', opacity: k.props.opacity })),
    );
const shownOpacity = (page: Page) =>
    page.evaluate(
        () =>
            (
                window.__fateboard!.state('canvas') as { getObjects: () => { opacity: number }[] }
            ).getObjects()[0].opacity,
    );

/** A rectangle fading in: opacity 0 @ 0 ms → 1 @ 600 ms; the playhead at 300 ms (9 frames at 30 fps). */
async function fadingRect(editor: Editor, page: Page): Promise<Locator> {
    await editor.addShape('Rectangle');
    const dock = await editor.openTimeline();
    await dock.getByRole('button', { name: 'Fade in', exact: true }).click();
    await expect.poll(() => keys(page).then((k) => k.map((x) => x.time))).toEqual([0, 600]);
    await expect.poll(() => editor.state('isPlaying')).toBe(false); // the preview has ended
    await dock.getByRole('button', { name: 'Stop', exact: true }).click(); // back to the start
    for (let i = 0; i < 9; i++) await dock.getByRole('button', { name: 'Next frame' }).click();
    await expect.poll(() => editor.state('currentTime')).toBe(300);
    return dock;
}

test('a breakdown blends the poses around the playhead and the stepped preview holds poses', async ({
    editor,
    page,
}) => {
    const dock = await fadingRect(editor, page);
    await dock.getByRole('radio', { name: 'Pose', exact: true }).click();
    await dock.getByRole('button', { name: 'Add breakdown' }).click();
    await expect
        .poll(() => keys(page))
        .toEqual([
            { time: 0, kind: 'key', opacity: 0 },
            { time: 300, kind: 'breakdown', opacity: 0.5 },
            { time: 600, kind: 'key', opacity: 1 },
        ]);
    await expect(dock.getByRole('button', { name: /Keyframe at .* · Breakdown · / })).toHaveCount(
        1,
    );

    // one frame before the breakdown: tweened, then held on the key pose before it
    await dock.getByRole('button', { name: 'Previous frame' }).click();
    const tweened = await shownOpacity(page);
    expect(tweened).toBeGreaterThan(0.3);
    expect(tweened).toBeLessThan(0.5);
    await dock.getByRole('button', { name: 'Stepped preview', exact: true }).click();
    await expect.poll(() => shownOpacity(page)).toBe(0);
    await dock.getByRole('button', { name: 'Stepped preview', exact: true }).click();
    await expect.poll(() => shownOpacity(page)).toBeCloseTo(tweened, 6);

    // the roles are saved with the page
    await page.waitForTimeout(1500); // autosave debounce
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect
        .poll(() => keys(page).then((k) => k.map((x) => x.kind)))
        .toEqual(['key', 'breakdown', 'key']);
});

test('B adds a halfway breakdown and Shift+K keys the whole pose (timeline focused)', async ({
    editor,
    page,
}) => {
    const dock = await fadingRect(editor, page);
    await dock.getByRole('button', { name: 'Next frame' }).focus();
    await page.keyboard.press('b');
    await expect
        .poll(() => keys(page).then((k) => k.map((x) => `${x.time}:${x.kind}`)))
        .toEqual(['0:key', '300:breakdown', '600:key']);
    await dock.getByRole('button', { name: 'Next frame' }).click(); // 333 ms
    await page.keyboard.press('Shift+K');
    await expect
        .poll(() => keys(page).then((k) => k.map((x) => x.time)))
        .toEqual([0, 300, 333, 600]);
});
