/**
 * What the service worker (`public/sw.js`, docs/PLATFORMS.md Phase 1) stores on install, so the editor opens
 * offline after one visit. Pure: `vite.config.ts` lists `dist/`, calls these and writes `sw-precache.js`.
 *
 * Stored up front: every JS / CSS chunk (an open board can still lazy-load a panel after a deploy removed the
 * old chunks), the app pages and the small images the UI uses. Not stored up front (cached when first used):
 * font files (only the faces a board uses), gallery / template images, site-only pages, the PDF and PSD readers.
 */
export const PRECACHE_SCRIPT = 'sw-precache.js';

/** The app's pages (prerendered route files, `routeFile` in seo/prerender.ts). */
const APP_PAGES = new Set([
    'index.html',
    'draw.html',
    'setting.html',
    'help.html',
    'command-palette.html',
]);
/** The readers for PDF and PSD files are larger than the editor: stored when the first such file is opened. */
const ON_FIRST_USE = /^assets\/(import-(pdf|psd)|pdf\.worker)/;
const SITE_ONLY_IMAGES = new Set(['og-image.png', 'demo.png']);

/** `files`: paths relative to `dist/`, with `/`. Returns the URLs to precache, sorted. */
export function precacheList(files: readonly string[]): string[] {
    return files
        .filter(
            (f) =>
                (/^assets\/[^/]+\.(js|css)$/.test(f) && !ON_FIRST_USE.test(f)) ||
                APP_PAGES.has(f) ||
                (/^[^/]+\.(svg|png|webmanifest)$/.test(f) && !SITE_ONLY_IMAGES.has(f)),
        )
        .map((f) => `/${f}`)
        .sort();
}

/** The script `sw.js` imports: the precache list and its version (a new version = an update). */
export const renderPrecacheScript = (files: readonly string[], version: string) =>
    `self.__FATE_PRECACHE = ${JSON.stringify({ version, files })};\n`;
