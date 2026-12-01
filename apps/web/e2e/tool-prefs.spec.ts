import { test, expect } from './fixtures';

/** BUG-222 (2026-12-01): paint tool settings and brush overrides survive a reload. */
test('spray settings and a brush override come back after a reload', async ({ editor, page }) => {
    await page.evaluate(() => {
        const s = (k: string) => window.__fateboard!.state(k) as (...a: unknown[]) => void;
        s('setSprayStyle')({ size: 123 });
        s('setStampOverride')('pencil-hb', { tiltSize: 0.5, penAngle: true });
    });
    await page.waitForTimeout(800); // saved 400 ms after the last change: prove it lands
    await page.reload();
    await editor.settledCanvasBox();
    const back = await page.evaluate(() => ({
        size: (window.__fateboard!.state('sprayStyle') as { size: number }).size,
        override: (window.__fateboard!.state('stampOverrides') as Record<string, object>)[
            'pencil-hb'
        ],
    }));
    expect(back).toEqual({ size: 123, override: { tiltSize: 0.5, penAngle: true } });
});
