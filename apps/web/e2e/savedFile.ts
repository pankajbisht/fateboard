import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

/**
 * The project inside a saved `.fateboard` (Q17: a zip with `project.json`; older files are plain JSON), read the
 * way any zip tool would: the central directory, then the entry. Pictures stay as `fateboard-asset:` references.
 */
export function readSavedProject(file: string): Record<string, unknown> {
    const buf = readFileSync(file);
    if (buf.readUInt32LE(0) !== 0x04034b50)
        return JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
    let eocd = buf.length - 22;
    while (eocd > 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
    let at = buf.readUInt32LE(eocd + 16);
    for (let i = 0; i < buf.readUInt16LE(eocd + 10); i++) {
        const method = buf.readUInt16LE(at + 10);
        const size = buf.readUInt32LE(at + 20);
        const nameLen = buf.readUInt16LE(at + 28);
        const skip = nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
        const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
        const local = buf.readUInt32LE(at + 42);
        if (name === 'project.json') {
            const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
            const data = buf.subarray(start, start + size);
            return JSON.parse(
                (method === 8 ? inflateRawSync(data) : data).toString('utf8'),
            ) as Record<string, unknown>;
        }
        at += 46 + skip;
    }
    throw new Error('no project.json in the saved file');
}
