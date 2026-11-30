// Fails when the installed Electron major is no longer supported (Electron supports the latest 3 majors).
// Run in CI (needs network for `npm view`). DESKTOP.md §5.2: upgrade at least every 8 weeks.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUPPORTED_MAJORS = 3;

/** @returns {{ supported: boolean, behind: number }} */
export function supportStatus(installed, latest) {
    const major = (version) => Number.parseInt(String(version).split('.')[0] ?? '', 10);
    const behind = major(latest) - major(installed);
    if (!Number.isFinite(behind)) throw new Error(`bad versions: ${installed} / ${latest}`);
    return { supported: behind < SUPPORTED_MAJORS, behind: Math.max(0, behind) };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const installed = JSON.parse(
        readFileSync(path.join(desktop, 'node_modules/electron/package.json'), 'utf8'),
    ).version;
    const latest = execFileSync('npm', ['view', 'electron', 'version'], {
        encoding: 'utf8',
        shell: process.platform === 'win32',
    }).trim();
    const { supported, behind } = supportStatus(installed, latest);
    const line = `[electron-support] installed ${installed}, latest ${latest} (${behind} major(s) behind)`;
    if (!supported) {
        console.error(`${line}: OUT OF SUPPORT. Upgrade with skill desktop-electron-upgrade.`);
        process.exit(1);
    }
    console.log(behind > 0 ? `${line}: supported, plan the upgrade.` : `${line}: current.`);
}
