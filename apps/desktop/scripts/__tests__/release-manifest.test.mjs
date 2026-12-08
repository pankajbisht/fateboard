import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { channelOf, parseInstaller, writeManifest } from '../release-manifest.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'fateboard-release-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const options = { version: '1.2.0', repo: 'o/r', date: '2027-02-01' };

describe('release manifest', () => {
    it('names the system, CPU and kind of an installer', () => {
        const of = (name) => parseInstaller(name, '1.2.0');
        expect(of('Fateboard-1.2.0-win-x64.exe')).toEqual({
            os: 'windows',
            arch: 'x64',
            kind: 'nsis',
        });
        expect(of('Fateboard-1.2.0-mac-universal.dmg')?.arch).toBe('universal');
        expect(of('Fateboard-1.2.0-linux-x86_64.AppImage')?.kind).toBe('appimage');
        expect(of('Fateboard-1.2.0-linux-amd64.deb')?.arch).toBe('x64');
        for (const no of [
            'Fateboard-1.2.0-mac-universal.dmg.blockmap',
            'Fateboard-1.1.0-win-x64.exe',
            'builder-debug.yml',
        ])
            expect(of(no)).toBeNull();
    });

    it('a version with a suffix is a beta', () => {
        expect(channelOf('1.2.0')).toBe('stable');
        expect(channelOf('1.2.0-beta.1')).toBe('beta');
    });

    it('writes checksums and releases.json, only when every system has an installer', async () => {
        writeFileSync(path.join(dir, 'Fateboard-1.2.0-win-x64.exe'), 'windows');
        writeFileSync(path.join(dir, 'Fateboard-1.2.0-mac-universal.dmg'), 'mac');
        await expect(writeManifest(dir, options)).rejects.toThrow('no installer for linux');

        writeFileSync(path.join(dir, 'Fateboard-1.2.0-linux-x86_64.AppImage'), 'linux');
        await writeManifest(dir, options);
        const digest = createHash('sha256').update('windows').digest('hex');
        expect(readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8')).toContain(
            `${digest}  Fateboard-1.2.0-win-x64.exe\n`,
        );
        const { schema, releases } = JSON.parse(
            readFileSync(path.join(dir, 'releases.json'), 'utf8'),
        );
        expect(schema).toBe(1);
        expect(releases[0].assets).toHaveLength(3);
        expect(releases[0].assets.find((a) => a.os === 'windows')).toMatchObject({
            url: 'https://github.com/o/r/releases/download/v1.2.0/Fateboard-1.2.0-win-x64.exe',
            size: 7,
            sha256: digest,
        });
    });
});
