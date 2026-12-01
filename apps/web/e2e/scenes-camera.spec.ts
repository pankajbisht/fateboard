import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures';

/** Scenes + camera (ROADMAP F4 8b, 2026-12-01). */
test('all pages export as one video and the open page comes back', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await editor.openDockTab('Pages');
    await page.getByRole('button', { name: 'Add page' }).click();
    await editor.addShape('Circle');
    const open = await editor.state('currentPageId');

    const dock = await editor.openTimeline();
    await dock
        .getByRole('radiogroup', { name: 'Timeline panes' })
        .getByRole('radio', { name: 'Export' })
        .click();
    await dock.getByRole('combobox', { name: 'Pages' }).click();
    await page.getByRole('option', { name: 'All pages (fade)' }).click();
    const download = page.waitForEvent('download', { timeout: 90_000 });
    await dock.getByRole('button', { name: 'Export video' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.mp4$/);
    const bytes = readFileSync((await file.path())!);
    expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
    await expect.poll(() => editor.state('currentPageId')).toBe(open);
});

test('a camera move is kept on the page', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    const dock = await editor.openTimeline();
    await dock
        .getByRole('radiogroup', { name: 'Timeline panes' })
        .getByRole('radio', { name: 'Export' })
        .click();
    await dock.getByRole('combobox', { name: 'Camera move' }).click();
    await page.getByRole('option', { name: 'Zoom in' }).click();
    const saved = await page.evaluate(() => {
        const c = window.__fateboard!.state('canvas') as { cameraMove?: { kind: string } };
        return c.cameraMove?.kind;
    });
    expect(saved).toBe('zoom-in');
});
