// Bundles the main process (TypeScript) into dist/main/main.js with esbuild. Electron itself stays external.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
await build({
    entryPoints: ['src/main/main.ts'],
    outfile: 'dist/main/main.js',
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    sourcemap: 'linked',
    legalComments: 'none',
    logLevel: 'warning',
});
console.log('[desktop] built dist/main/main.js');
