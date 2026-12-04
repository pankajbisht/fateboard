// @vitest-environment node
/**
 * The build plugin that writes `sw-precache.js` (vite.config.ts `serviceWorkerPrecache`) must use the build's own
 * output folder. BUG-306: it read a fixed `dist/`, so `vite build --mode e2e --outDir dist-e2e` (the E2E web server)
 * failed on a fresh CI checkout with ENOENT, and locally rewrote the production `dist/` instead.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { serviceWorkerPrecache } from '../../../../vite.config';
import { PRECACHE_SCRIPT } from '../precache';

type Hook = Plugin['configResolved'] | Plugin['closeBundle'];
const call = (hook: Hook, ...args: unknown[]) => {
    const fn = (typeof hook === 'function' ? hook : hook?.handler) as
        ((...a: unknown[]) => unknown) | undefined;
    return fn?.call({}, ...args);
};

let root = '';
afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = '';
});

describe('serviceWorkerPrecache', () => {
    it('writes the list into the folder the build wrote (--outDir dist-e2e), not dist/', () => {
        root = mkdtempSync(join(tmpdir(), 'fate-sw-'));
        mkdirSync(join(root, 'dist-e2e', 'assets'), { recursive: true });
        writeFileSync(join(root, 'dist-e2e', 'index.html'), '<!doctype html>');
        writeFileSync(join(root, 'dist-e2e', 'assets', 'index-abc.js'), 'console.info(1)');

        const plugin = serviceWorkerPrecache();
        call(plugin.configResolved, {
            root,
            build: { outDir: 'dist-e2e' },
        } as unknown as ResolvedConfig);
        call(plugin.closeBundle);

        const script = join(root, 'dist-e2e', PRECACHE_SCRIPT);
        expect(existsSync(script)).toBe(true);
        expect(readFileSync(script, 'utf8')).toContain('assets/index-abc.js');
        expect(existsSync(join(root, 'dist'))).toBe(false);
    });
});
