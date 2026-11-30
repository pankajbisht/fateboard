import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    buildCsp,
    contentTypeFor,
    inlineScriptHashes,
    resolveRequest,
    responseHeaders,
} from '../assets';

const root = path.resolve('/srv/renderer');
const file = (p: string) => path.join(root, p);

describe('assets: resolveRequest', () => {
    it('serves index.html for the root', () => {
        expect(resolveRequest(root, 'app://fateboard/')).toEqual({
            ok: true,
            candidates: [file('index.html')],
        });
    });

    it('tries the pre-rendered page, a folder index, then the SPA index for a route', () => {
        expect(resolveRequest(root, 'app://fateboard/draw')).toEqual({
            ok: true,
            candidates: [file('draw.html'), file('draw/index.html'), file('index.html')],
        });
        expect(resolveRequest(root, 'app://fateboard/help/')).toEqual({
            ok: true,
            candidates: [file('help.html'), file('help/index.html'), file('index.html')],
        });
    });

    it('never replaces a missing asset with index.html', () => {
        expect(resolveRequest(root, 'app://fateboard/assets/app-1.js?x=1')).toEqual({
            ok: true,
            candidates: [file('assets/app-1.js')],
        });
    });

    it.each([
        'app://fateboard/../../etc/passwd',
        'app://fateboard/%2e%2e/%2e%2e/etc/passwd',
        'app://fateboard/assets/%2e%2e%2f%2e%2e%2f%2e%2e%2fsecret.txt',
    ])('keeps %s inside the root', (url) => {
        const result = resolveRequest(root, url);
        if (!result.ok) return;
        for (const candidate of result.candidates)
            expect(candidate.startsWith(root + path.sep)).toBe(true);
    });

    it.each([
        ['app://fateboard/a%5C..%5C..%5Csecret', 400],
        ['app://fateboard/a%00.js', 400],
        ['app://fateboard/%E0%A4%A', 400],
        ['app://evil/draw', 403],
        ['https://fateboard/draw', 403],
        ['nonsense', 400],
    ] as const)('rejects %s with %i', (url, status) => {
        expect(resolveRequest(root, url)).toEqual({ ok: false, status });
    });

    it('only allows GET and HEAD', () => {
        expect(resolveRequest(root, 'app://fateboard/', 'HEAD').ok).toBe(true);
        expect(resolveRequest(root, 'app://fateboard/', 'POST')).toEqual({
            ok: false,
            status: 405,
        });
    });
});

describe('assets: headers', () => {
    it('maps content types and falls back to octet-stream', () => {
        expect(contentTypeFor('a/b.JS')).toBe('text/javascript; charset=utf-8');
        expect(contentTypeFor('x.woff2')).toBe('font/woff2');
        expect(contentTypeFor('x.exe')).toBe('application/octet-stream');
    });

    it('hashes executable inline scripts only', () => {
        const html =
            '<script>window.a=1</script><script type="module">b()</script>' +
            '<script type="application/ld+json">{"x":1}</script><script src="/x.js"></script>';
        const hashes = inlineScriptHashes(html);
        expect(hashes).toHaveLength(2);
        for (const hash of hashes) expect(hash).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/);
    });

    it('builds a CSP with no eval, no remote scripts and no analytics', () => {
        const csp = buildCsp(["'sha256-abc='"]);
        expect(csp).toContain("script-src 'self' 'sha256-abc='");
        expect(csp).toContain("object-src 'none'");
        expect(csp).toContain("frame-ancestors 'none'");
        expect(csp).not.toMatch(/unsafe-eval|googletagmanager|google-analytics|\*/);
        const scriptSrc = csp.split('; ').find((d) => d.startsWith('script-src')) ?? '';
        expect(scriptSrc).not.toContain('https:');
    });

    it('sends CSP and nosniff on every response', () => {
        const headers = responseHeaders('index.html', Buffer.from('<script>x()</script>'));
        expect(headers['Content-Type']).toBe('text/html; charset=utf-8');
        expect(headers['Content-Security-Policy']).toMatch(/script-src 'self' 'sha256-/);
        expect(headers['X-Content-Type-Options']).toBe('nosniff');
        expect(responseHeaders('a.png', Buffer.from(''))['Content-Security-Policy']).toBeDefined();
    });
});
