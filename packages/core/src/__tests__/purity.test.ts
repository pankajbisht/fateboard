// Guard: @fateboard/core stays pure (packages/core/README.md). Every non-test source file may import only
// relative files inside this package. A new third-party import must be added to ALLOWED on purpose.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED: readonly string[] = [];
const isTest = (file: string) => /(^|\/)__tests__\/|\.test\.ts$/.test(file);

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? sourceFiles(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
}

function importsOf(code: string): string[] {
    const found = code.matchAll(
        /(?:\bfrom\s*|\bimport\s*\(?\s*|\bexport\s[^'"]*?from\s*)['"]([^'"]+)['"]/g,
    );
    return [...found].map((m) => m[1]!);
}

describe('@fateboard/core purity', () => {
    const files = sourceFiles(src)
        .filter((f) => f.endsWith('.ts'))
        .map((f) => path.relative(src, f))
        .filter((f) => !isTest(f));

    it('has source files to check', () => {
        expect(files.length).toBeGreaterThan(0);
    });

    it.each(files)('%s imports only its own package', (file) => {
        const bad = importsOf(readFileSync(path.join(src, file), 'utf8')).filter((spec) => {
            if (ALLOWED.includes(spec)) return false;
            if (!spec.startsWith('.')) return true; // a package or app alias: react, fabric, @/…, node:fs
            const target = path.resolve(path.dirname(path.join(src, file)), spec);
            return !target.startsWith(src + path.sep); // a relative path that escapes packages/core/src
        });
        expect(bad).toEqual([]);
    });
});
