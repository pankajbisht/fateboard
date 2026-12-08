/**
 * A small zip writer / reader for `.fateboard` files (decision Q17 = zip container, owner 2026-12-01). In-house,
 * no dependency: entries are stored or deflated with the browser's `CompressionStream('deflate-raw')`. Plain zip
 * (no zip64, no encryption, no data descriptors): enough for a project and its pictures (< 4 GB), and any zip
 * tool can open the file. Names are UTF-8.
 */
export interface ZipEntryInput {
    name: string;
    data: Uint8Array;
    /** deflate it (text, JSON); pictures that are already compressed are stored as they are */
    compress: boolean;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

let crcTable: Uint32Array | null = null;
export function crc32(data: Uint8Array): number {
    if (!crcTable) {
        crcTable = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            crcTable[n] = c >>> 0;
        }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(data: Uint8Array) {
    const stream = new CompressionStream('deflate-raw');
    const source = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(source).arrayBuffer());
}

export const canZip = () =>
    typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

/** The bytes of a zip with `entries`, in order. */
export async function writeZip(entries: readonly ZipEntryInput[]): Promise<Uint8Array> {
    const parts: Uint8Array[] = [];
    const central: Uint8Array[] = [];
    let offset = 0;
    for (const entry of entries) {
        const name = enc.encode(entry.name);
        const packed = entry.compress ? await deflate(entry.data) : entry.data;
        const method = entry.compress ? 8 : 0;
        const crc = crc32(entry.data);

        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true);
        local.setUint16(4, 20, true); // version needed
        local.setUint16(6, 0x0800, true); // UTF-8 names
        local.setUint16(8, method, true);
        local.setUint32(14, crc, true);
        local.setUint32(18, packed.length, true);
        local.setUint32(22, entry.data.length, true);
        local.setUint16(26, name.length, true);
        parts.push(new Uint8Array(local.buffer), name, packed);

        const dir = new DataView(new ArrayBuffer(46));
        dir.setUint32(0, 0x02014b50, true);
        dir.setUint16(4, 20, true);
        dir.setUint16(6, 20, true);
        dir.setUint16(8, 0x0800, true);
        dir.setUint16(10, method, true);
        dir.setUint32(16, crc, true);
        dir.setUint32(20, packed.length, true);
        dir.setUint32(24, entry.data.length, true);
        dir.setUint16(28, name.length, true);
        dir.setUint32(42, offset, true);
        central.push(new Uint8Array(dir.buffer), name);

        offset += 30 + name.length + packed.length;
    }
    const dirSize = central.reduce((n, c) => n + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, dirSize, true);
    end.setUint32(16, offset, true);

    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
    let p = 0;
    for (const c of all) {
        out.set(c, p);
        p += c.length;
    }
    return out;
}

/** Whether `bytes` start like a zip. */
export const isZip = (bytes: Uint8Array) =>
    bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/**
 * What a `.fateboard` may unpack to: a few MB of deflate can hold gigabytes. A board becomes one string when it
 * opens, which no browser can build much past this, so no board that opens is refused.
 */
const LIMITS = { maxBytes: 1024 ** 3, maxEntries: 10_000 };

const tooBig = () => new Error('This file is too big to open.');

/** Inflates `data`, giving up as soon as it passes `max` bytes. */
async function inflate(data: Uint8Array, max: number): Promise<Uint8Array> {
    const reader = new Blob([data as Uint8Array<ArrayBuffer>])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))
        .getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    for (;;) {
        // the platform's error for bad deflate data says nothing
        const { done, value } = await reader.read().catch(() => {
            throw new Error('This file is damaged.');
        });
        if (done) break;
        size += value.length;
        if (size > max) {
            await reader.cancel();
            throw tooBig();
        }
        chunks.push(value as Uint8Array<ArrayBuffer>);
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** Every file in a zip, by name. Rejects on a damaged, unsupported or too big zip. */
export async function readZip(
    bytes: Uint8Array,
    limits: Partial<typeof LIMITS> = {},
): Promise<Map<string, Uint8Array>> {
    const { maxBytes, maxEntries } = { ...LIMITS, ...limits };
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
        if (view.getUint32(i, true) === 0x06054b50) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0) throw new Error('This file is damaged (no zip directory).');
    const count = view.getUint16(eocd + 10, true);
    if (count > maxEntries) throw new Error('This file has too many parts to open.');
    let at = view.getUint32(eocd + 16, true);
    let left = maxBytes;
    const files = new Map<string, Uint8Array>();
    for (let i = 0; i < count; i++) {
        if (view.getUint32(at, true) !== 0x02014b50) throw new Error('This file is damaged.');
        const method = view.getUint16(at + 10, true);
        const crc = view.getUint32(at + 16, true);
        const packedSize = view.getUint32(at + 20, true);
        const nameLen = view.getUint16(at + 28, true);
        const extraLen = view.getUint16(at + 30, true);
        const commentLen = view.getUint16(at + 32, true);
        const local = view.getUint32(at + 42, true);
        const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
        at += 46 + nameLen + extraLen + commentLen;

        if (view.getUint32(local, true) !== 0x04034b50) throw new Error('This file is damaged.');
        const start =
            local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const packed = bytes.subarray(start, start + packedSize);
        let data: Uint8Array;
        if (method === 0) data = packed;
        else if (method === 8) data = await inflate(packed, left);
        else throw new Error(`"${name}" uses a zip compression this app cannot read.`);
        left -= data.length;
        if (left < 0) throw tooBig();
        if (crc32(data) !== crc) throw new Error(`"${name}" is damaged (checksum).`);
        files.set(name, data);
    }
    return files;
}
