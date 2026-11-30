/**
 * Maps app://fateboard/<path> requests to files of the copied web build (renderer/), as pure functions.
 * The Electron handler (protocol.ts) only reads the files this module allows.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { APP_HOST, APP_SCHEME } from './policy';

export type Resolution =
    { ok: true; candidates: string[] } | { ok: false; status: 400 | 403 | 405 };

/**
 * Files to try, in order, for a request. Rules:
 * - only our scheme + host, only GET / HEAD;
 * - no backslashes, NUL bytes or bad escapes; `..` cannot leave the root;
 * - a path without an extension is a route: `<p>.html`, `<p>/index.html`, then the SPA `index.html`;
 * - a path with an extension is a file and is never replaced by index.html (missing = 404).
 */
export function resolveRequest(root: string, url: string, method = 'GET'): Resolution {
    if (method !== 'GET' && method !== 'HEAD') return { ok: false, status: 405 };
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return { ok: false, status: 400 };
    }
    if (parsed.protocol !== `${APP_SCHEME}:` || parsed.host !== APP_HOST) {
        return { ok: false, status: 403 };
    }
    let pathname: string;
    try {
        pathname = decodeURIComponent(parsed.pathname);
    } catch {
        return { ok: false, status: 400 };
    }
    if (pathname.includes('\\') || pathname.includes('\0')) return { ok: false, status: 400 };

    const normalized = path.posix.normalize(`/${pathname}`);
    const inRoot = (relative: string) => {
        const full = path.resolve(root, `.${relative}`);
        const rootWithSep = path.resolve(root) + path.sep;
        return full.startsWith(rootWithSep) ? full : null;
    };

    const index = inRoot('/index.html');
    if (!index) return { ok: false, status: 403 };
    if (normalized === '/') return { ok: true, candidates: [index] };

    const trimmed = normalized.replace(/\/+$/, '');
    if (path.posix.extname(trimmed) !== '') {
        const file = inRoot(trimmed);
        return file ? { ok: true, candidates: [file] } : { ok: false, status: 403 };
    }
    const routes = [inRoot(`${trimmed}.html`), inRoot(`${trimmed}/index.html`)];
    if (routes.some((route) => route === null)) return { ok: false, status: 403 };
    return { ok: true, candidates: [...(routes as string[]), index] };
}

const CONTENT_TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.wasm': 'application/wasm',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
};

export function contentTypeFor(file: string): string {
    return CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/** sha256 hashes of executable inline <script> blocks (JSON-LD and other data blocks are skipped). */
export function inlineScriptHashes(html: string): string[] {
    const hashes: string[] = [];
    const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    for (const match of html.matchAll(pattern)) {
        const attrs = match[1] ?? '';
        if (/\bsrc\s*=/i.test(attrs)) continue;
        const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
        if (type && type !== 'module' && type !== 'text/javascript') continue;
        const digest = createHash('sha256')
            .update(match[2] ?? '', 'utf8')
            .digest('base64');
        hashes.push(`'sha256-${digest}'`);
    }
    return [...new Set(hashes)];
}

/**
 * Content-Security-Policy header for every response. It applies on top of the web build's own <meta> CSP
 * (the browser enforces both), so the stricter one wins. Desktop differences: no analytics hosts at all,
 * no remote scripts. Google Fonts stay allowed until the fonts are bundled (DESKTOP.md §2).
 */
export function buildCsp(scriptHashes: readonly string[]): string {
    return [
        "default-src 'self'",
        `script-src 'self'${scriptHashes.length ? ` ${scriptHashes.join(' ')}` : ''}`,
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "connect-src 'self' https://fonts.googleapis.com",
        "worker-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-src 'none'",
        "frame-ancestors 'none'",
    ].join('; ');
}

export function responseHeaders(file: string, body: Buffer): Record<string, string> {
    const contentType = contentTypeFor(file);
    const scripts = contentType.startsWith('text/html')
        ? inlineScriptHashes(body.toString('utf8'))
        : [];
    return {
        'Content-Type': contentType,
        'Content-Security-Policy': buildCsp(scripts),
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Opener-Policy': 'same-origin',
    };
}
