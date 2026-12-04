/** Opening PDF and Photoshop files (2026-12-03): real files, read in the browser under the site's security policy. */
import { writePsdUint8Array, type Psd } from 'ag-psd';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const open = (page: Page, name: string, data: Uint8Array | string) =>
    page
        .locator('input[type="file"][accept*=".fateboard"]')
        .first()
        .setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(data) });

/** The page as a PNG export would show it: RGBA at page px. */
const pixel = (page: Page, x: number, y: number) =>
    page.evaluate(
        ([px, py]) => {
            const c = (window.__fateboard!.state('canvas') as any).toCanvasElement(1);
            return Array.from(
                c.getContext('2d')!.getImageData(px!, py!, 1, 1).data as Uint8ClampedArray,
            );
        },
        [x, y],
    );
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]!) <= 6);

/** A hand-made PDF: every page 200 × 100 points, the base font not in the file. */
function pdf(pages: string[]): string {
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        ...pages.flatMap((content, i) => [
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
            `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
        ]),
    ];
    let out = '%PDF-1.4\n';
    const at = objects.map((o, i) => {
        const offset = out.length;
        out += `${i + 1} 0 obj\n${o}\nendobj\n`;
        return offset;
    });
    const xref = out.length;
    out += `xref\n0 ${at.length + 1}\n0000000000 65535 f \n`;
    out += at.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
    return `${out}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
}

test('a PDF opens as pages of its own size, with a picture of every page', async ({
    editor,
    page,
}) => {
    await open(
        page,
        'report.pdf',
        pdf(['1 0 0 rg 0 0 100 100 re f', 'BT /F1 90 Tf 10 15 Td (MM) Tj ET']),
    );
    await expect
        .poll(async () => (await editor.state<unknown[]>('pages')).length, { timeout: 20_000 })
        .toBe(3);
    const pages = await editor.state<{ id: string; name: string }[]>('pages');
    expect(pages.slice(1).map((p) => p.name)).toEqual(['report 1', 'report 2']);
    // the first one is shown: red on the left, white on the right, 200 × 100 points = 267 × 133 px
    await expect.poll(() => editor.state('currentPageId')).toBe(pages[1]!.id);
    await expect.poll(async () => near(await pixel(page, 40, 60), [255, 0, 0, 255])).toBe(true);
    expect(near(await pixel(page, 220, 60), [255, 255, 255, 255])).toBe(true);
    expect(await editor.state('selectedPreset')).toMatchObject({ width: 267, height: 133 });

    // the second one has words in a font the file does not carry
    await page.evaluate((id) => (window.__fateboard!.state('switchPage') as any)(id), pages[2]!.id);
    const dark = () =>
        page.evaluate(() => {
            const c = (window.__fateboard!.state('canvas') as any).toCanvasElement(1);
            const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
            let n = 0;
            for (let i = 0; i < data.length; i += 4) if (data[i]! < 80) n++;
            return n;
        });
    await expect.poll(dark).toBeGreaterThan(1500);
});

test('a Photoshop file opens as board layers: folder, blend mode, opacity, hidden, clipping, mask', async ({
    editor,
    page,
}) => {
    const flat = (w: number, h: number, rgba: number[]) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(Array.from({ length: w * h }, () => rgba).flat()),
    });
    const psd: Psd = {
        width: 300,
        height: 200,
        children: [
            { name: 'Sky', left: 0, top: 0, imageData: flat(300, 200, [0, 0, 255, 255]) },
            {
                name: 'Things',
                opened: true,
                blendMode: 'pass through',
                children: [
                    {
                        name: 'Half',
                        ...{ left: 100, top: 50, imageData: flat(100, 100, [255, 0, 0, 255]) },
                        // only its left half shows
                        mask: {
                            ...{ left: 100, top: 50, right: 150, bottom: 150, defaultColor: 0 },
                            imageData: flat(50, 100, [255, 255, 255, 255]),
                        },
                    },
                    {
                        ...{ name: 'Shade', blendMode: 'multiply', opacity: 0.5, clipping: true },
                        ...{ left: 0, top: 0, imageData: flat(10, 10, [128, 128, 128, 255]) },
                    },
                ],
            },
            {
                ...{ name: 'Secret', hidden: true, left: 0, top: 0 },
                imageData: flat(300, 200, [0, 255, 0, 255]),
            },
        ],
    };
    await open(page, 'poster.psd', writePsdUint8Array(psd));
    await expect
        .poll(async () => (await editor.state<unknown[]>('pages')).length, { timeout: 20_000 })
        .toBe(2);
    await expect.poll(async () => (await editor.objects()).length).toBe(4);
    expect(await editor.state('selectedPreset')).toMatchObject({ width: 300, height: 200 });

    const layers = await page.evaluate(() =>
        (window.__fateboard!.state('canvas') as any).docLayers.map((l: any) => ({
            ...{ name: l.name, kind: l.kind, blend: l.blend, clip: l.clip, visible: l.visible },
            opacity: Math.round(l.opacity * 10) / 10,
            inFolder: !!l.parentId,
        })),
    );
    const plain = { blend: 'normal', clip: false, visible: true, opacity: 1, kind: 'layer' };
    expect(layers).toEqual([
        { ...plain, name: 'Sky', inFolder: false },
        { ...plain, name: 'Things', kind: 'folder', inFolder: false },
        { ...plain, name: 'Half', inFolder: true },
        { ...plain, name: 'Shade', blend: 'multiply', clip: true, opacity: 0.5, inFolder: true },
        { ...plain, name: 'Secret', visible: false, inFolder: false },
    ]);

    await expect.poll(async () => near(await pixel(page, 120, 100), [255, 0, 0, 255])).toBe(true);
    expect(near(await pixel(page, 180, 100), [0, 0, 255, 255])).toBe(true); // masked away: the sky
    expect(near(await pixel(page, 280, 180), [0, 0, 255, 255])).toBe(true); // nothing green: hidden
});

test('damaged files say so and leave the board alone', async ({ editor, page, consoleErrors }) => {
    for (const [name, kind] of [
        ['broken.pdf', 'PDF'],
        ['broken.psd', 'PSD'],
    ] as const) {
        await open(page, name, 'this is no such file');
        const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
        await expect(dialog).toContainText(`Can't open ${kind}`, { timeout: 20_000 });
        await dialog
            .getByRole('button', { name: /OK|Close|Got it/ })
            .first()
            .click();
        await expect(dialog).toHaveCount(0);
    }
    expect(await editor.state<unknown[]>('pages')).toHaveLength(1);
    expect(await editor.objects()).toHaveLength(0);
    // the importer logs why, nothing else went wrong
    expect(consoleErrors).toHaveLength(2);
    expect(consoleErrors.every((t) => /^\[import\] (PDF|PSD) failed/.test(t))).toBe(true);
    consoleErrors.length = 0;
});
