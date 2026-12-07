import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Solo combos (docs/COMBAT_PACK.md §10.2, owner 2026-12-07: "martial art animation are for couple but not single
 * character"): one character plays the user's own boxing / Muay Thai / MMA moves, saved by name.
 */
const clipMoves = (page: Page) =>
    page.evaluate(() => {
        type Clip = { fightClip?: { recipe?: { acting?: { combo?: { moves: string[] } } } } };
        const canvas = window.__fateboard!.state('canvas') as { getObjects: () => Clip[] };
        const clip = canvas.getObjects().filter((o) => o.fightClip);
        return clip.pop()?.fightClip?.recipe?.acting?.combo?.moves ?? null;
    });

test('build a combo for one character, save it, preview and place it', async ({ editor, page }) => {
    test.setTimeout(120_000);
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: /^Meera/ }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('combobox', { name: 'Body' }).click();
    await page.getByRole('option', { name: 'Your combo (pick the moves)' }).click();
    // the length comes from the moves
    await expect(studio.getByRole('combobox', { name: 'Length' })).toHaveCount(0);

    await studio.getByRole('combobox', { name: 'Start from' }).click();
    await page.getByRole('option', { name: 'Muay Thai: kicks, knee, elbow' }).click();
    await studio.getByRole('button', { name: 'Remove move 6' }).click();
    await studio.getByRole('combobox', { name: 'Move to add' }).click();
    await page.getByRole('option', { name: /Cross/ }).first().click();
    await studio.getByRole('button', { name: 'Add move' }).click();
    const moves = studio.getByRole('list', { name: 'Moves in your combo' });
    await expect(moves.getByRole('listitem')).toHaveCount(6);
    // the order can be changed
    await studio.getByRole('button', { name: 'Move move 6 up' }).click();
    await expect(moves.getByRole('listitem').nth(4)).toContainText('Cross');

    await studio.getByRole('textbox', { name: 'Combo name' }).fill('Bag work');
    await studio.getByRole('button', { name: 'Save combo' }).click();
    await expect(studio.getByRole('combobox', { name: 'Start from' })).toContainText('Bag work');

    await studio.getByRole('button', { name: 'Preview' }).click();
    await expect(studio.getByRole('img', { name: 'Meera, animation preview' })).toBeVisible();
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toBeHidden({ timeout: 60_000 });
    await expect.poll(() => clipMoves(page), { timeout: 30_000 }).toContain('cs-cross');

    // saved combos are there after a reload
    await page.reload();
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: /^Meera/ }).click();
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('combobox', { name: 'Body' }).click();
    await page.getByRole('option', { name: 'Your combo (pick the moves)' }).click();
    await studio.getByRole('combobox', { name: 'Start from' }).click();
    await expect(page.getByRole('option', { name: 'Bag work' })).toBeVisible();
});
