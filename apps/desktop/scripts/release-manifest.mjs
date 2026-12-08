// Writes SHA256SUMS and releases.json for the installers of one release (apps/web/docs/DESKTOP.md §9, §10).
//   node scripts/release-manifest.mjs <folder with the installers> <owner/repo>
// The version is this package's. releases.json holds this release only; `notes` is written by a person.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KINDS = {
    exe: 'nsis',
    msi: 'msi',
    dmg: 'dmg',
    zip: 'zip',
    AppImage: 'appimage',
    deb: 'deb',
    rpm: 'rpm',
};
const SYSTEMS = { win: 'windows', mac: 'macos', linux: 'linux' };
const ARCHES = { x64: 'x64', amd64: 'x64', x86_64: 'x64', arm64: 'arm64', universal: 'universal' };
/** macOS: LSMinimumSystemVersion of the packaged app; the others: DESKTOP.md §11. */
const MIN_OS = { windows: '10', macos: '13', linux: 'glibc 2.35' };

export const channelOf = (version) => (version.includes('-') ? 'beta' : 'stable');

/** `Fateboard-<version>-<os>-<arch>.<ext>` (electron-builder.yml artifactName), or null for any other file. */
export function parseInstaller(name, version) {
    const prefix = `Fateboard-${version}-`;
    if (!name.startsWith(prefix)) return null;
    const m = /^(win|mac|linux)-([a-z0-9_]+)\.([A-Za-z]+)$/.exec(name.slice(prefix.length));
    if (!m || !ARCHES[m[2]] || !KINDS[m[3]]) return null;
    return { os: SYSTEMS[m[1]], arch: ARCHES[m[2]], kind: KINDS[m[3]] };
}

async function sha256(file) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

export async function writeManifest(dir, { version, repo, date }) {
    const assets = [];
    const sums = [];
    for (const name of readdirSync(dir).sort()) {
        const parsed = parseInstaller(name, version);
        if (!parsed) continue;
        const file = path.join(dir, name);
        const digest = await sha256(file);
        sums.push(`${digest}  ${name}`);
        assets.push({
            ...parsed,
            url: `https://github.com/${repo}/releases/download/v${version}/${name}`,
            size: statSync(file).size,
            sha256: digest,
        });
    }
    // a system without an installer means a build went missing: no release from that
    const missing = Object.values(SYSTEMS).filter((os) => !assets.some((a) => a.os === os));
    if (missing.length) throw new Error(`no installer for ${missing.join(', ')} in ${dir}`);

    const release = {
        version,
        channel: channelOf(version),
        shell: 'electron',
        date,
        yanked: false,
        notes: '',
        minOs: MIN_OS,
        assets,
    };
    writeFileSync(path.join(dir, 'SHA256SUMS'), `${sums.join('\n')}\n`);
    writeFileSync(
        path.join(dir, 'releases.json'),
        `${JSON.stringify({ schema: 1, releases: [release] }, null, 4)}\n`,
    );
    return release;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [dir, repo] = process.argv.slice(2);
    if (!dir || !repo) throw new Error('usage: release-manifest.mjs <folder> <owner/repo>');
    const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const { version } = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'));
    const date = new Date().toISOString().slice(0, 10);
    const release = await writeManifest(path.resolve(dir), { version, repo, date });
    console.log(
        `[release] ${release.version} (${release.channel}): ${release.assets.length} installers`,
    );
}
