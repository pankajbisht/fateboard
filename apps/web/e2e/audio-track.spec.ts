import { test, expect } from './fixtures';

/** A short silent-ish WAV (8 kHz mono, 16-bit) made in the test. */
function wav(seconds: number): Buffer {
    const rate = 8000;
    const n = Math.round(rate * seconds);
    const b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0);
    b.writeUInt32LE(36 + n * 2, 4);
    b.write('WAVEfmt ', 8);
    b.writeUInt32LE(16, 16);
    b.writeUInt16LE(1, 20);
    b.writeUInt16LE(1, 22);
    b.writeUInt32LE(rate, 24);
    b.writeUInt32LE(rate * 2, 28);
    b.writeUInt16LE(2, 32);
    b.writeUInt16LE(16, 34);
    b.write('data', 36);
    b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), 44 + i * 2);
    return b;
}

/** Audio track (ROADMAP F4 8a, 2026-12-01). */
test('a sound file goes on the timeline and is saved with the page', async ({ editor, page }) => {
    await editor.openTimeline();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add sound' }).click();
    await (await chooser).setFiles({ name: 'beep.wav', mimeType: 'audio/wav', buffer: wav(1.5) });

    await expect(page.getByRole('button', { name: 'Mute beep' })).toBeVisible();
    const saved = await page.evaluate(() => {
        const get = window.__fateboard!.state('getAnimationData') as () => {
            audio?: { name: string; duration: number }[];
        };
        return get().audio?.map((c) => [c.name, Math.round(c.duration / 100)]);
    });
    expect(saved).toEqual([['beep', 15]]);

    await page.getByRole('button', { name: 'Mute beep' }).click();
    await expect(page.getByRole('button', { name: 'Unmute beep' })).toBeVisible();
});

test('a video export carries the sound', async ({ editor, page }) => {
    await editor.addShape('Rectangle');
    const dock = await editor.openTimeline();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add sound' }).click();
    await (await chooser).setFiles({ name: 'beep.wav', mimeType: 'audio/wav', buffer: wav(1) });
    await expect(page.getByRole('button', { name: 'Mute beep' })).toBeVisible();
    await page.evaluate(() =>
        (window.__fateboard!.state('setAnimDuration') as (ms: number) => void)(1000),
    );

    await dock
        .getByRole('radiogroup', { name: 'Timeline panes' })
        .getByRole('radio', { name: 'Export' })
        .click();
    const download = page.waitForEvent('download', { timeout: 60_000 });
    await dock.getByRole('button', { name: 'Export video' }).click();
    const file = await download;
    const bytes = (await import('node:fs')).readFileSync((await file.path())!).toString('latin1');
    // an MP4 names its audio codec (AAC: mp4a, or Opus); a WebM has an audio track entry (A_OPUS)
    expect(/mp4a|Opus|A_OPUS/.test(bytes)).toBe(true);
});
