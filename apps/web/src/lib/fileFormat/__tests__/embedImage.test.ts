/** BUG-159 (owner 2026-12-05): a picture placed from a site address is kept in the project as a `data:` URL. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { embedImageSource } from '../embedImage';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
// a response whose blob is the page's Blob (jsdom's FileReader refuses Node's own, which `Response` gives)
const answer = (blob: Blob, status = 200) =>
    vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue({ ok: status < 400, status, blob: async () => blob } as Response);

afterEach(() => vi.restoreAllMocks());

describe('embedImageSource', () => {
    it('reads an image address into a data: URL', async () => {
        answer(new Blob([JPEG], { type: 'image/jpeg' }));
        await expect(embedImageSource('/template/morning.jpg')).resolves.toBe(
            'data:image/jpeg;base64,/9j/4A==',
        );
    });

    it('keeps the address when it cannot be read, is missing or is not an image', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('offline'));
        await expect(embedImageSource('/template/a.jpg')).resolves.toBe('/template/a.jpg');
        answer(new Blob(['nope'], { type: 'text/plain' }), 404);
        await expect(embedImageSource('/template/b.jpg')).resolves.toBe('/template/b.jpg');
        answer(new Blob(['<html>'], { type: 'text/html' }));
        await expect(embedImageSource('/template/c.jpg')).resolves.toBe('/template/c.jpg');
    });

    it('a data: URL is already embedded: nothing is fetched', async () => {
        const fetched = vi.spyOn(globalThis, 'fetch');
        await expect(embedImageSource('data:image/png;base64,AA==')).resolves.toBe(
            'data:image/png;base64,AA==',
        );
        expect(fetched).not.toHaveBeenCalled();
    });
});
