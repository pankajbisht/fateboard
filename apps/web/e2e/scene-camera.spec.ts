import { test, expect } from './fixtures';

/**
 * The scene camera by hand and in clips (docs/CHARACTER_STUDIO.md §11, owner 2026-12-07: "camera system is not
 * good"): drag to circle, scroll to come closer, one undo per drag, and a clip with a moving camera.
 */
type Camera = { position: [number, number, number]; yaw: number };

test('drag circles the cast, the wheel comes closer, and a clip takes a camera move', async ({
    editor,
    page,
}) => {
    test.setTimeout(120_000);
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: 'New scene' }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });
    const stage = studio.getByRole('group', { name: /^Scene stage/ });
    const camera = () =>
        page.evaluate(
            () => (window.__fateboard!.state('studioScene') as { camera: Camera }).camera,
        );
    await expect(stage).toBeVisible();
    const before = await camera();
    const box = (await stage.boundingBox())!;
    // an empty corner of the picture (the sky)
    const from = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.3 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 150, from.y, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await camera()).yaw).not.toBe(before.yaw);

    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await camera()).yaw).toBe(before.yaw);

    const depth = (c: Camera) => Math.hypot(c.position[0], c.position[2]);
    await page.mouse.move(from.x, from.y);
    await page.mouse.wheel(0, -400);
    await expect.poll(async () => depth(await camera())).toBeLessThan(depth(before));

    await studio.getByRole('radio', { name: 'Camera' }).click();
    await studio.getByRole('button', { name: 'Frame everyone' }).click();

    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('combobox', { name: 'Camera in the clip' }).click();
    await page.getByRole('option', { name: 'Circle round' }).click();
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden({ timeout: 60_000 });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (
                    window.__fateboard!.state('canvas') as {
                        getObjects: () => {
                            fightClip?: { recipe?: { options?: { camera?: string } } };
                        }[];
                    }
                )
                    .getObjects()
                    .map((o) => o.fightClip?.recipe?.options?.camera)
                    .filter(Boolean),
            ),
        )
        .toEqual(['circle']);
});
