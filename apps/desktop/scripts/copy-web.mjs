// Copies the web app's BUILD OUTPUT (never its source) into renderer/, and its icon into build/.
// Build the web app first, in apps/web:  VITE_GA_ID= npm run build   (analytics off for desktop).
// Another folder can be passed with FATEBOARD_WEB_DIST (CI uses the downloaded web artifact).
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.resolve(here, '..');
const source = path.resolve(
    process.env.FATEBOARD_WEB_DIST ?? path.join(desktop, '..', 'web', 'dist'),
);

if (!existsSync(path.join(source, 'index.html'))) {
    console.error(`[desktop] No web build at ${source}. Run "npm run build" in apps/web first.`);
    process.exit(1);
}

const renderer = path.join(desktop, 'renderer');
rmSync(renderer, { recursive: true, force: true });
// dereference: copy real files, so the app never follows a symlink out of renderer/.
cpSync(source, renderer, { recursive: true, dereference: true });
// Web-only files the desktop app does not need.
for (const file of ['robots.txt', 'sitemap.xml', '404.html', 'CNAME']) {
    rmSync(path.join(renderer, file), { force: true });
}

mkdirSync(path.join(desktop, 'build'), { recursive: true });
cpSync(path.join(renderer, 'icon-512.png'), path.join(desktop, 'build', 'icon.png'));
console.log(`[desktop] copied web build from ${source}`);
