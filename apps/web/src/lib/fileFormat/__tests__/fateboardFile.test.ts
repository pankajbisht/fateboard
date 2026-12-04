// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ASSET_PREFIX, packProject, unpackProject } from '../fateboardFile';
import { crc32, isZip, readZip, writeZip } from '../zip';

const png = `data:image/png;base64,${Buffer.from(new Uint8Array(4000).map((_, i) => i % 251)).toString('base64')}`;
const project = {
    app: 'fateboard',
    version: 1,
    pages: [
        {
            id: 'a',
            canvasJSON: {
                objects: [
                    { src: png },
                    { src: png },
                    { fill: 'red', tiny: 'data:image/png;base64,AA==' },
                ],
            },
        },
    ],
};

describe('.fateboard zip container (Q17)', () => {
    it('crc32 matches the zip standard', () => {
        expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    });

    it('a zip written is read back byte for byte', async () => {
        const data = new TextEncoder().encode('hello hello hello');
        const zip = await writeZip([
            { name: 'a.txt', data, compress: true },
            { name: 'b.bin', data: new Uint8Array([1, 2, 3]), compress: false },
        ]);
        expect(isZip(zip)).toBe(true);
        const files = await readZip(zip);
        expect(new TextDecoder().decode(files.get('a.txt'))).toBe('hello hello hello');
        expect([...files.get('b.bin')!]).toEqual([1, 2, 3]);
    });

    it('a damaged zip is refused (checksum)', async () => {
        const zip = await writeZip([
            { name: 'a', data: new Uint8Array([1, 2, 3]), compress: false },
        ]);
        zip[30 + 1] ^= 0xff; // a byte of the stored data
        await expect(readZip(zip)).rejects.toThrow(/damaged/);
        await expect(readZip(new Uint8Array([1, 2, 3]))).rejects.toThrow(/damaged/);
    });

    it('pictures become files once; the round trip gives the same project', async () => {
        const json = JSON.stringify(project);
        const { bytes, zipped } = await packProject(json);
        expect(zipped).toBe(true);
        expect(bytes.length).toBeLessThan(json.length / 2);
        const files = await readZip(bytes);
        expect([...files.keys()].filter((k) => k.startsWith('assets/'))).toHaveLength(1);
        expect(new TextDecoder().decode(files.get('mimetype'))).toBe('application/x-fateboard');
        expect(new TextDecoder().decode(files.get('project.json'))).toContain(ASSET_PREFIX);
        expect(new TextDecoder().decode(files.get('project.json'))).toContain(
            'data:image/png;base64,AA==',
        ); // tiny stays
        expect(await unpackProject(bytes)).toBe(json);
    });

    it('older plain JSON files still open', async () => {
        const json = '{"pages":[]}';
        expect(await unpackProject(new TextEncoder().encode(json))).toBe(json);
    });
});
