import { test, expect } from './fixtures';

/**
 * Combat Sports Pack in the Scene Studio (docs/COMBAT_PACK.md): an exchange spaces and poses two characters, its
 * effects can be tuned, a combo plays on the page as a clip the timeline steps through, and a saved combo stays.
 */
type Fight = {
    exchange: string;
    contact: string;
    intensity: string;
    effects: Record<string, boolean>;
};
type Clip = {
    fightClip?: { count: number; first: number; start: number; fps: number };
    __clipFrame?: number;
    __clipShow?: unknown;
    getObjects: () => unknown[];
};

async function twoFighters(
    editor: { openPanel: (n: string) => Promise<void> },
    page: import('@playwright/test').Page,
) {
    await editor.openPanel('Characters');
    await page.getByRole('button', { name: 'New scene' }).click();
    const studio = page.getByRole('dialog', { name: 'Character Studio' });
    await studio.getByRole('radio', { name: 'Cast' }).click();
    await studio.getByRole('button', { name: 'Add character' }).click();
    await studio.getByRole('button', { name: 'Add character' }).click();
    // everything that moves is in the Animate tab (2026-12-07)
    await studio.getByRole('radio', { name: 'Animate' }).click();
    await studio.getByRole('radio', { name: 'Two' }).click();
    return studio;
}
const fight = (page: import('@playwright/test').Page) =>
    page.evaluate(
        () =>
            ((window.__fateboard!.state('studioScene') as { fight?: Fight } | null)?.fight ??
                null) as Fight | null,
    );

test('an exchange poses both fighters; its effects can be tuned; one undo puts it back', async ({
    editor,
    page,
}) => {
    const studio = await twoFighters(editor, page);
    const exchanges = studio.getByRole('group', { name: 'Exchanges' });
    await expect(exchanges).toBeVisible();
    await exchanges.getByRole('button', { name: 'Cross lands' }).click();
    await expect.poll(async () => (await fight(page))?.exchange).toBe('cross-hit');
    expect((await fight(page))!.contact).toBe('hit');

    await studio.getByRole('combobox', { name: 'Effect strength' }).click();
    await page.getByRole('option', { name: 'Dramatic (manga)' }).click();
    await expect.poll(async () => (await fight(page))?.intensity).toBe('dramatic');
    await studio.getByRole('switch', { name: 'Sweat drops' }).click();
    await expect.poll(async () => (await fight(page))?.effects.sweat).toBe(false);
    await expect(studio.getByRole('button', { name: 'Close-up on impact' })).toBeVisible();

    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await fight(page))?.effects.sweat).toBe(true);
});

test('a combo plays on the page as a clip the timeline steps through', async ({ editor, page }) => {
    test.setTimeout(120_000);
    const studio = await twoFighters(editor, page);
    await studio.getByRole('button', { name: 'Place animation' }).click();
    const clip = () =>
        page.evaluate(() => {
            const objs = (
                window.__fateboard!.state('canvas') as { getObjects: () => Clip[] }
            ).getObjects();
            const c = objs.find((o) => o.fightClip);
            if (!c?.fightClip) return null;
            const { count } = c.fightClip;
            return {
                count,
                // one image painted with the frame for the playhead (2026-12-04: a drawing per frame before)
                kids: c.getObjects().length,
                shown: c.__clipFrame ?? -1,
                duration: window.__fateboard!.state('animDuration') as number,
                end: c.fightClip.start + (count / c.fightClip.fps) * 1000,
            };
        });
    await expect.poll(clip, { timeout: 60_000 }).not.toBeNull();
    // it plays right away: stop at the start to step through it
    await page.evaluate(() => (window.__fateboard!.state('stop') as () => void)());
    const first = (await clip())!;
    expect(first.count).toBeGreaterThan(10);
    expect(first.kids).toBe(1);
    expect(first.duration).toBeGreaterThanOrEqual(Math.floor(first.end));
    await expect.poll(async () => (await clip())!.shown).toBe(0);
    // scrub to the middle: a later frame shows
    await page.evaluate(
        (t) => (window.__fateboard!.state('seek') as (ms: number) => void)(t),
        first.end / 2,
    );
    await expect.poll(async () => (await clip())!.shown).toBeGreaterThan(0);
});

// 2026-11-27 (owner): "Play on page" made the app slow (one clip = 12k shapes, 16 MB in every undo step and
// autosave) and the timeline had to be found by hand. Now the clip plays on the timeline right away, is saved as
// a poster + recipe, and an undo / redo brings it back. 2026-12-04: the clip is one image painted from cached
// frames, so a redo paints from the same frames (nothing is drawn again).
test('Placing opens the timeline and plays; the clip stays light through undo and redo', async ({
    editor,
    page,
}) => {
    test.setTimeout(120_000);
    const studio = await twoFighters(editor, page);
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toHaveCount(0, { timeout: 60_000 });
    const dock = page.getByRole('region', { name: 'Timeline' });
    await expect(dock.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect.poll(() => editor.state<number>('currentTime')).toBeGreaterThan(0);
    await page.evaluate(() => (window.__fateboard!.state('pause') as () => void)());

    const live = () =>
        page.evaluate(() => {
            const c = (window.__fateboard!.state('canvas') as { getObjects: () => Clip[] })
                .getObjects()
                .find((o) => o.fightClip);
            if (!c?.fightClip) return null;
            return { kids: c.getObjects().length, painted: typeof c.__clipShow === 'function' };
        });
    expect(await live()).toEqual({ kids: 1, painted: true });
    const historyMB = () =>
        page.evaluate(
            () =>
                (window.__fateboard!.state('undoStack') as string[]).reduce(
                    (n, s) => n + s.length,
                    0,
                ) / 1e6,
        );
    await expect.poll(historyMB).toBeGreaterThan(0);
    expect(await historyMB()).toBeLessThan(1);

    // undo takes the clip away, redo brings it back, painting from its frames again
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(live).toBeNull();
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(live, { timeout: 30_000 }).toEqual({ kids: 1, painted: true });
});

test('a fight combo previews in the stage before it is placed', async ({ editor, page }) => {
    const studio = await twoFighters(editor, page);
    await studio.getByRole('button', { name: 'Preview' }).click();
    await expect(studio.getByRole('img', { name: /animation preview/i })).toBeVisible();
    await studio.getByRole('button', { name: 'Stop preview' }).click();
    await expect(studio.getByRole('img', { name: /animation preview/i })).toHaveCount(0);
});

test('a combo you build is saved and still there after a reload', async ({ editor, page }) => {
    const studio = await twoFighters(editor, page);
    await studio.getByRole('button', { name: 'Clear steps' }).click();
    await studio.getByRole('button', { name: 'Add step' }).click();
    await studio.getByRole('button', { name: 'Add step' }).click();
    await expect(
        studio.getByRole('list', { name: 'Your combo' }).getByRole('listitem'),
    ).toHaveCount(2);
    await studio.getByRole('textbox', { name: 'Combo name' }).fill('Double jab');
    await studio.getByRole('button', { name: 'Save combo' }).click();
    const saved = () =>
        page.evaluate(() =>
            (window.__fateboard!.state('fightCombos') as { name: string }[]).map((c) => c.name),
        );
    await expect.poll(saved).toEqual(['Double jab']);
    await page.reload();
    await page.waitForFunction(() => !!window.__fateboard?.ready());
    await page.evaluate(() =>
        (window.__fateboard!.state('loadFightCombos') as () => Promise<void>)(),
    );
    await expect.poll(saved).toEqual(['Double jab']);
});

test('two characters do something friendly: preview and place', async ({ editor, page }) => {
    test.setTimeout(120_000);
    const studio = await twoFighters(editor, page);
    await studio.getByRole('radio', { name: 'Friendly' }).click();
    await studio.getByRole('combobox', { name: 'What they do' }).click();
    await page.getByRole('option', { name: 'Hug', exact: true }).click();
    await studio.getByRole('button', { name: 'Preview' }).click();
    await expect(studio.getByRole('img', { name: /animation preview/i })).toBeVisible();
    await studio.getByRole('button', { name: 'Place animation' }).click();
    await expect(studio).toHaveCount(0, { timeout: 60_000 });
    await expect
        .poll(() =>
            page.evaluate(() =>
                (
                    window.__fateboard!.state('canvas') as {
                        getObjects: () => { fightClip?: { recipe?: { action?: string } } }[];
                    }
                )
                    .getObjects()
                    .map((o) => o.fightClip?.recipe?.action)
                    .filter(Boolean),
            ),
        )
        .toEqual(['hug']);
});
