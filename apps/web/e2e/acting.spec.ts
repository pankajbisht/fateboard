import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * The studio's Animate tab (docs/COMBAT_PACK.md §10, 2026-12-04, owner: "my animation hangs the screen … animation
 * tool should be part of character and scene … character animation preview should be with that"). Character mode
 * and Scene mode preview a clip in the stage, then place it on the page, where it is ONE image the timeline steps
 * through. The frames are baked in a worker and drawn a frame per task: the page never freezes (it used to freeze
 * for 2.5–10 s while every frame was built as Fabric shapes).
 */
type Clip = {
    fightClip?: {
        count: number;
        start: number;
        fps: number;
        recipe?: { kind?: string; acting?: { posture: string; across?: boolean } };
    };
    __clipFrame?: number;
    getObjects: () => unknown[];
};

/** The newest clip on the page: its kind, frame count, children, the frame it shows and where it ends. */
const clip = (page: Page) =>
    page.evaluate(() => {
        const objs = (
            window.__fateboard!.state('canvas') as { getObjects: () => Clip[] }
        ).getObjects();
        const c = objs.filter((o) => o.fightClip).pop();
        if (!c?.fightClip) return null;
        return {
            kind: c.fightClip.recipe?.kind,
            acting: c.fightClip.recipe?.acting,
            count: c.fightClip.count,
            kids: c.getObjects().length,
            frame: c.__clipFrame ?? -1,
            end: c.fightClip.start + (c.fightClip.count / c.fightClip.fps) * 1000,
        };
    });

/** Records long tasks from now on; the returned function gives the longest (ms). */
async function watchLongTasks(page: Page) {
    await page.evaluate(() => {
        const w = window as unknown as { __longest: number };
        w.__longest = 0;
        new PerformanceObserver((list) => {
            for (const e of list.getEntries()) w.__longest = Math.max(w.__longest, e.duration);
        }).observe({ type: 'longtask' });
    });
    return () => page.evaluate(() => (window as unknown as { __longest: number }).__longest);
}

async function stepThrough(page: Page) {
    await page.evaluate(() => (window.__fateboard!.state('stop') as () => void)());
    const first = (await clip(page))!;
    // one image, not a drawing per frame
    expect(first.kids).toBe(1);
    await expect.poll(async () => (await clip(page))!.frame).toBe(0);
    await page.evaluate(
        (t) => (window.__fateboard!.state('seek') as (ms: number) => void)(t),
        first.end / 2,
    );
    await expect.poll(async () => (await clip(page))!.frame).toBeGreaterThan(0);
    return first;
}

test('Character mode: preview a character acting in the stage, then place it on the page', async ({
    editor,
    page,
}) => {
    test.setTimeout(120_000);
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: /^Meera/ }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('combobox', { name: 'Body' }).click();
    await page.getByRole('option', { name: 'Wave' }).click();
    await studio.getByRole('combobox', { name: 'Length' }).click();
    await page.getByRole('option', { name: '2 seconds' }).click();

    const longest = await watchLongTasks(page);
    await studio.getByRole('button', { name: 'Preview' }).click();
    await expect(studio.getByRole('img', { name: 'Meera, animation preview' })).toBeVisible();
    // the frames are drawn in the background; the status clears when they are all there (and, empty, it hides:
    // a plain role query no longer finds it then)
    await expect(studio.getByRole('status', { includeHidden: true })).toHaveText('', {
        timeout: 60_000,
    });
    // the page never froze while 24 frames were drawn (before: one task of 2.5–10 s)
    expect(await longest()).toBeLessThan(1000);

    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden();
    await expect.poll(() => clip(page), { timeout: 30_000 }).not.toBeNull();
    const placed = await stepThrough(page);
    expect(placed.kind).toBe('character');
    expect(placed.count).toBe(24);
});

test('Scene mode: one character acts on the page as a clip the timeline steps through', async ({
    editor,
    page,
}) => {
    test.setTimeout(120_000);
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: 'New scene' }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('radio', { name: 'Animate' }).click();
    // one character: no one to take turns with
    await studio.getByRole('combobox', { name: 'Mouth' }).click();
    await expect(page.getByRole('option', { name: 'Take turns talking' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await studio.getByRole('combobox', { name: 'Body' }).click();
    await page.getByRole('option', { name: 'Wave' }).click();
    await studio.getByRole('combobox', { name: 'Length' }).click();
    await page.getByRole('option', { name: '2 seconds' }).click();
    const longest = await watchLongTasks(page);
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden();
    await expect.poll(() => clip(page), { timeout: 60_000 }).not.toBeNull();
    const placed = await stepThrough(page);
    expect(placed.kind).toBe('acting');
    expect(placed.count).toBe(24);
    expect(await longest()).toBeLessThan(1000);
});

test('Moving and fighting: a scene character walks across, a lone character shadow boxes', async ({
    editor,
    page,
}) => {
    // owner 2026-12-04: "you missed lot of common animation like walking, running, speaking, and … fighting"
    test.setTimeout(180_000);
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: 'New scene' }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('combobox', { name: 'Body' }).click();
    await page.getByRole('option', { name: 'Walk' }).click();
    // walking crosses the scene unless asked to stay on the spot
    await expect(studio.getByRole('switch', { name: /Move across the scene/ })).toBeChecked();
    await studio.getByRole('combobox', { name: 'Length' }).click();
    await page.getByRole('option', { name: '2 seconds' }).click();
    const longest = await watchLongTasks(page);
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden();
    await expect.poll(() => clip(page), { timeout: 60_000 }).not.toBeNull();
    const walked = await stepThrough(page);
    expect(walked.kind).toBe('acting');
    expect(walked.acting?.posture).toBe('walk');
    expect(walked.acting?.across).toBeUndefined();
    expect(await longest()).toBeLessThan(1000);

    // Character mode: the fight pack's punches, baked in the worker like any clip
    await page.getByRole('button', { name: /^Meera/ }).click();
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('combobox', { name: 'Body' }).click();
    await page.getByRole('option', { name: 'Punches (shadow boxing)' }).click();
    await studio.getByRole('combobox', { name: 'Length' }).click();
    await page.getByRole('option', { name: '2 seconds' }).click();
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden();
    await expect.poll(() => clip(page), { timeout: 60_000 }).not.toBeNull();
    await expect.poll(async () => (await clip(page))!.kind).toBe('character');
    const boxed = await stepThrough(page);
    expect(boxed.kind).toBe('character');
    expect(boxed.acting?.posture).toBe('shadow-box');
});

test('two actions one after another make one longer clip', async ({ editor, page }) => {
    test.setTimeout(120_000);
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: 'New scene' }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('radio', { name: 'Animate' }).click();
    const pick = async (body: string) => {
        await studio.getByRole('combobox', { name: 'Body' }).click();
        await page.getByRole('option', { name: body, exact: true }).click();
        await studio.getByRole('combobox', { name: 'Length' }).click();
        await page.getByRole('option', { name: '2 seconds' }).click();
        await studio.getByRole('button', { name: /^Add to .* sequence$/ }).click();
    };
    await pick('Walk');
    await pick('Bow');
    await expect(studio.getByRole('list', { name: 'Sequence' }).getByRole('listitem')).toHaveCount(
        2,
    );
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden({ timeout: 60_000 });
    await expect.poll(() => clip(page), { timeout: 60_000 }).not.toBeNull();
    // 4 seconds of drawings
    expect((await stepThrough(page)).count).toBe(48);
});
