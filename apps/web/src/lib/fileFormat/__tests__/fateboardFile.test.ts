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

describe('.fateboard unpacking limits (a small file must not fill the memory)', () => {
    const zeros = (n: number, compress: boolean) => ({
        name: `${n}-${compress}`,
        data: new Uint8Array(n),
        compress,
    });

    it('stops when the unpacked files pass the size limit, together or alone', async () => {
        for (const compress of [true, false]) {
            const zip = await writeZip([zeros(600, compress), zeros(601, compress)]);
            await expect(readZip(zip, { maxBytes: 1000 })).rejects.toThrow(/too big/);
            expect((await readZip(zip, { maxBytes: 1201 })).size).toBe(2);
        }
        const bomb = await writeZip([zeros(1_000_000, true)]);
        await expect(readZip(bomb, { maxBytes: 1000 })).rejects.toThrow(/too big/);
    });

    it('refuses more entries than the limit', async () => {
        const zip = await writeZip([zeros(1, false), zeros(2, false)]);
        await expect(readZip(zip, { maxEntries: 1 })).rejects.toThrow(/too many/);
    });
});

describe('.fateboard damaged files (seeded fuzz)', () => {
    it('opens or rejects with an Error, whatever bytes are changed or cut', async () => {
        const good = (await packProject(JSON.stringify(project))).bytes;
        let seed = 1;
        const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
        for (let run = 0; run < 500; run++) {
            const bytes = good.slice(0, run % 5 === 0 ? random(good.length) : good.length);
            for (let k = random(4) + 1; k > 0 && bytes.length; k--)
                bytes[random(bytes.length)] = random(256);
            const result = await unpackProject(bytes).catch((error: unknown) => error);
            if (typeof result !== 'string') expect((result as Error).message).toBeTruthy();
        }
    }, 30_000);
});
