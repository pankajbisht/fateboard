// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { precacheList, renderPrecacheScript } from '../precache';

describe('service worker precache (PWA)', () => {
    it('stores the app chunks, pages and UI images, not fonts, galleries or site-only images', () => {
        const list = precacheList([
            'index.html',
            'draw.html',
            'gallery/a.html',
            'assets/index-1.js',
            'assets/index-1.css',
            'assets/inter-400.woff2',
            'assets/import-pdf-1.js',
            'assets/import-psd-1.js',
            'assets/pdf.worker.min-1.js',
            'icon-192.png',
            'og-image.png',
            'template/big.png',
            'site.webmanifest',
            'sitemap.xml',
        ]);
        expect(list).toEqual([
            '/assets/index-1.css',
            '/assets/index-1.js',
            '/draw.html',
            '/icon-192.png',
            '/index.html',
            '/site.webmanifest',
        ]);
    });

    it('writes the list and version for sw.js', () => {
        expect(renderPrecacheScript(['/a.js'], 'v1')).toBe(
            'self.__FATE_PRECACHE = {"version":"v1","files":["/a.js"]};\n',
        );
    });
});
