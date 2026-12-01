import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures';

/** Export > PDF (ROADMAP F6, 2026-12-01): one PDF page per board page, the open page comes back. */
test('Export PDF downloads every page and returns to the open page', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    await editor.openDockTab('Pages');
    await page.getByRole('button', { name: 'Add page' }).click();
    await editor.addShape('Circle');
    const open = await editor.state('currentPageId');

    await editor.openDockTab('Export');
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export PDF' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('fateboard.pdf');
    const text = readFileSync(await download.path()).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    await expect.poll(() => editor.state('currentPageId')).toBe(open);
});
