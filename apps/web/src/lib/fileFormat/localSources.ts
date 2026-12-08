/**
 * Files opened from disk keep only images that travel with them (BUG-160, decision Q13, owner 2026-12-05): `data:`
 * and `blob:` sources and this site's own files. Anything else would be fetched when the file opens (the file's
 * author learns when and from where it was opened) and, from another site, taints the canvas so PNG export and
 * thumbnails fail. The opener drops those references and says how many it left out.
 */

/** Keys whose string value the app or Fabric fetches (images, pattern sources, audio clips). */
const REF_KEYS = new Set(['src', 'source', 'href', 'xlink:href', 'url']);

const here = () => globalThis.location?.origin ?? '';

/**
 * `scheme://host`: `URL.origin` is "null" for a scheme the parser does not know, such as the desktop app's
 * `app://fateboard` outside Electron; a `blob:` address takes the site it was made on.
 */
const siteOf = (u: URL): string =>
    u.protocol === 'blob:' ? siteOf(new URL(u.pathname)) : `${u.protocol}//${u.host}`;

/** `data:`, or a `blob:` / http(s) address on `origin` (relative addresses resolve to it). */
export function isLocalSource(src: string, origin: string = here()): boolean {
    const s = src.trim();
    if (/^data:/i.test(s)) return true;
    if (!origin || origin === 'null') return false;
    try {
        const site = new URL(origin);
        const u = new URL(s, site);
        if (!['blob:', 'http:', 'https:', site.protocol].includes(u.protocol)) return false;
        return (u.host !== '' || u.protocol === 'blob:') && siteOf(u) === siteOf(site);
    } catch {
        return false;
    }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const remoteIn = (o: Obj, origin: string) =>
    Object.entries(o).some(
        ([k, v]) =>
            REF_KEYS.has(k) && typeof v === 'string' && !!v.trim() && !isLocalSource(v, origin),
    );

/**
 * A board or project (parsed JSON) without the objects that point at another site: an image or an audio clip
 * leaves its list, a pattern fill or a background image becomes `null`. Returns a copy and how many were dropped.
 */
export function dropRemoteRefs(
    value: unknown,
    origin: string = here(),
): { value: unknown; dropped: number } {
    let dropped = 0;
    const walk = (v: unknown): unknown => {
        if (Array.isArray(v)) {
            const out: unknown[] = [];
            for (const x of v) {
                if (isObj(x) && remoteIn(x, origin)) dropped++;
                else out.push(walk(x));
            }
            return out;
        }
        if (!isObj(v)) return v;
        const out: Obj = {};
        for (const [k, x] of Object.entries(v)) {
            if (isObj(x) && remoteIn(x, origin)) {
                dropped++;
                out[k] = null;
            } else out[k] = walk(x);
        }
        return out;
    };
    if (isObj(value) && remoteIn(value, origin)) return { value: null, dropped: 1 };
    return { value: walk(value), dropped };
}

/** Elements that fetch their `href` (an external `<use>` loads another document). */
const FETCHING = new Set(['image', 'feimage', 'use']);
const CSS_URL = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;
const CSS_IMPORT = /@import[^;]*;?/gi;

/**
 * An SVG file without references to other sites: `<image>`, `<feImage>` and external `<use>` elements are
 * removed, CSS `url(…)` becomes `none` and `@import` goes. Unchanged text when nothing was dropped or the file is
 * not readable SVG (the importer reports that itself).
 */
export function dropRemoteSvgRefs(
    text: string,
    origin: string = here(),
): { text: string; dropped: number } {
    if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined')
        return { text, dropped: 0 };
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (doc.getElementsByTagName('parsererror').length) return { text, dropped: 0 };
    let dropped = 0;
    const local = (ref: string) => ref.trim().startsWith('#') || isLocalSource(ref, origin);
    const css = (s: string) =>
        s
            .replace(CSS_IMPORT, () => (dropped++, ''))
            .replace(CSS_URL, (m, _q, ref: string) => {
                if (local(ref)) return m;
                dropped++;
                return 'none';
            });
    for (const el of [...doc.getElementsByTagName('*')]) {
        if (!el.isConnected) continue;
        const ref = el.getAttribute('href') ?? el.getAttribute('xlink:href');
        if (ref && FETCHING.has(el.localName.toLowerCase()) && !local(ref)) {
            el.remove();
            dropped++;
            continue;
        }
        const style = el.getAttribute('style');
        if (style) el.setAttribute('style', css(style));
        if (el.localName.toLowerCase() === 'style' && el.textContent)
            el.textContent = css(el.textContent);
        for (const attr of ['fill', 'stroke', 'filter', 'mask', 'clip-path']) {
            const v = el.getAttribute(attr);
            if (v && /url\(/i.test(v)) el.setAttribute(attr, css(v));
        }
    }
    return dropped
        ? { text: new XMLSerializer().serializeToString(doc), dropped }
        : { text, dropped };
}

/** Deeper than any board nests (groups in groups); beyond it, walking the file would overflow the stack. */
export const MAX_DEPTH = 500;

/** Whether parsed JSON nests deeper than `max`. Iterative: it must not overflow on the file it refuses. */
export function isTooDeep(value: unknown, max: number = MAX_DEPTH): boolean {
    const stack: [unknown, number][] = [[value, 1]];
    while (stack.length) {
        const [v, depth] = stack.pop()!;
        if (!v || typeof v !== 'object') continue;
        if (depth > max) return true;
        for (const child of Object.values(v)) stack.push([child, depth + 1]);
    }
    return false;
}
