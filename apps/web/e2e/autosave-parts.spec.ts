import { expect, test } from './fixtures';

/** Every record key of the project database that is a photo part. */
const photoParts = () =>
    new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('fateboard-data');
        open.onerror = () => reject(open.error);
        open.onsuccess = async () => {
            const db = open.result;
            let count = 0;
            for (const name of Array.from(db.objectStoreNames)) {
                const keys = await new Promise<IDBValidKey[]>((done) => {
                    const all = db.transaction(name).objectStore(name).getAllKeys();
                    all.onsuccess = () => done(all.result);
                });
                count += keys.filter((k) => String(k).includes('project.v2.asset.')).length;
            }
            db.close();
            resolve(count);
        };
    });

// BUG-164, BUG-239: the autosave is split into parts; a photo used twice is stored once.
test('a duplicated photo is saved once and both copies survive a reload', async ({
    editor,
    page,
}) => {
    const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 200;
        const ctx = c.getContext('2d')!;
        const noise = ctx.createImageData(200, 200);
        for (let i = 0; i < noise.data.length; i++)
            noise.data[i] = i % 4 === 3 ? 255 : Math.random() * 255;
        ctx.putImageData(noise, 0, 0);
        return c.toDataURL('image/png').split(',')[1];
    });
    const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: 'Open Board' }).first().click(),
    ]);
    await chooser.setFiles({
        name: 'noise.png',
        mimeType: 'image/png',
        buffer: Buffer.from(b64, 'base64'),
    });
    const types = async () => (await editor.objects()).map((o) => o.type);
    await expect.poll(types).toEqual(['image']);
    await page.keyboard.press('ControlOrMeta+d');
    await expect.poll(types).toEqual(['image', 'image']);

    await expect.poll(() => page.evaluate(photoParts), { timeout: 10_000 }).toBe(1);
    await page.waitForTimeout(1500); // the save after the duplicate
    expect(await page.evaluate(photoParts)).toBe(1);

    await page.reload();
    // the editor is not there yet on the first polls
    await expect.poll(() => types().catch(() => [])).toEqual(['image', 'image']);
});
