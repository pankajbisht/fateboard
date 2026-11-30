import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Web and desktop are separate projects (owner rule, 2026-11-30). Desktop only consumes the web BUILD OUTPUT
 * (scripts/copy-web.mjs); the web app never knows about Electron.
 */
const desktop = path.resolve(__dirname, '../../..');
const web = path.resolve(desktop, '../web');

function files(dir: string, exts: string[]): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) out.push(...files(full, exts));
        else if (exts.some((ext) => name.endsWith(ext))) out.push(full);
    }
    return out;
}

const importPattern = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;
const specifiers = (file: string) =>
    [...readFileSync(file, 'utf8').matchAll(importPattern)].map((m) => m[1] ?? '');

describe('web / desktop separation', () => {
    it('desktop code never imports web source', () => {
        const sources = ['src', 'scripts', 'e2e'].flatMap((d) =>
            files(path.join(desktop, d), ['.ts', '.mjs', '.js']),
        );
        expect(sources.length).toBeGreaterThan(0);
        for (const file of sources) {
            for (const spec of specifiers(file)) {
                expect(spec, `${path.relative(desktop, file)} imports ${spec}`).not.toMatch(
                    /(^|\/)web(\/|$)|^@\/|^@(store|components|lib|hooks)\b/,
                );
            }
        }
    });

    it('desktop package has no web runtime dependencies', () => {
        const pkg = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8')) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
        };
        const all = { ...pkg.dependencies, ...pkg.devDependencies };
        for (const name of ['react', 'react-dom', 'fabric', 'zustand', 'vite'])
            expect(all).not.toHaveProperty(name);
    });

    it('web source never imports Electron', () => {
        for (const file of files(path.join(web, 'src'), ['.ts', '.tsx'])) {
            for (const spec of specifiers(file)) {
                expect(spec, path.relative(web, file)).not.toMatch(/^electron(\/|$)|^@electron\//);
            }
        }
    });
});
