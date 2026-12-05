import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Character Studio skeleton keys (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"): pose the character
 * by a joint and by dragging a hand, key two poses on the Animate tab's strip, place them as a clip, step through
 * it on the timeline, and find it again after a reload (the recipe keeps the keys; the drawings are baked again).
 */
type Clip = {
    fightClip?: { count: number; start: number; fps: number; recipe?: { kind?: string } };
    __clipFrame?: number;
};

const clip = (page: Page) =>
    page.evaluate(() => {
        const objs = (
            window.__fateboard!.state('canvas') as { getObjects: () => Clip[] }
        ).getObjects();
        const c = objs.filter((o) => o.fightClip).pop();
        if (!c?.fightClip) return null;
        return {
            kind: c.fightClip.recipe?.kind,
            count: c.fightClip.count,
            frame: c.__clipFrame ?? -1,
            end: c.fightClip.start + (c.fightClip.count / c.fightClip.fps) * 1000,
        };
    });

test('pose by joint and by hand, key two poses, place them, play them, reload', async ({
    editor,
    page,
}) => {
    test.setTimeout(120_000);
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: /^Meera/ }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });

    // key the standing pose at 0 s
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('radio', { name: 'Pose keys' }).click();
    await studio.getByRole('button', { name: 'Key pose', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Key pose at 0 s' })).toBeVisible();
    await studio.getByRole('slider', { name: 'Time' }).fill('2');

    // pose: bend the left knee, lift the right hand with its handle
    await studio.getByRole('radio', { name: 'Poses' }).click();
    await studio.getByRole('combobox', { name: 'Joint' }).click();
    await page.getByRole('option', { name: 'Left knee' }).click();
    await studio.getByRole('slider', { name: 'Bend' }).fill('60');
    const hand = studio.getByRole('button', { name: /^Move the right hand/ });
    await hand.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowUp');
    await expect(studio.getByRole('img', { name: /^Meera, custom pose/ })).toBeVisible();

    // drag the left hand with the mouse: it follows the pointer (stage point → world point → arm)
    const left = studio.getByRole('button', { name: /^Move the left hand/ });
    const a = (await left.boundingBox())!;
    const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const to = { x: from.x + 15, y: from.y - 45 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await expect
        .poll(async () => {
            const b = (await left.boundingBox())!;
            return Math.hypot(b.x + b.width / 2 - to.x, b.y + b.height / 2 - to.y);
        })
        .toBeLessThan(6);

    // back on Animate, Pose keys is still open: key it at 2 s
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('button', { name: 'Key pose', exact: true }).click();
    const keys = studio.getByRole('group', { name: 'Keys' }).getByRole('button');
    await expect(keys).toHaveCount(2);

    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden();
    await expect.poll(() => clip(page), { timeout: 30_000 }).not.toBeNull();
    const placed = (await clip(page))!;
    expect(placed.kind).toBe('keys');
    expect(placed.count).toBe(36); // 3 s at 12 drawings a second

    // the timeline steps through the drawings
    await page.evaluate(() => (window.__fateboard!.state('stop') as () => void)());
    await expect.poll(async () => (await clip(page))!.frame).toBe(0);
    await page.evaluate(
        (t) => (window.__fateboard!.state('seek') as (ms: number) => void)(t),
        placed.end / 2,
    );
    await expect.poll(async () => (await clip(page))!.frame).toBeGreaterThan(0);

    await page.waitForTimeout(1500); // autosave debounce
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await expect.poll(async () => (await clip(page))?.kind, { timeout: 30_000 }).toBe('keys');
});

for (const scheme of ['light', 'dark'] as const) {
    test(`Pose keys with keys on the strip has no axe violations (${scheme})`, async ({
        editor,
        page,
    }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await editor.openPanel('Characters');
        await page.getByRole('button', { name: /^Meera/ }).click();
        const studio = page.getByRole('dialog', { name: 'Character Studio' });
        await studio.getByRole('radio', { name: 'Animate' }).click();
        await studio.getByRole('radio', { name: 'Pose keys' }).click();
        await studio.getByRole('button', { name: 'Key pose', exact: true }).click();
        await studio.getByRole('slider', { name: 'Time' }).fill('2');
        await studio.getByRole('button', { name: 'Key pose', exact: true }).click();
        // the Animate tab only: the Poses tab (handles, joints) is scanned in character-studio.spec.ts
        const { violations, passes } = await new AxeBuilder({ page })
            .include('[role="dialog"] aside')
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
            .analyze();
        // the selector matched: rules ran on the panel
        expect(passes.length).toBeGreaterThan(5);
        expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`)).toEqual([]);
    });
}
