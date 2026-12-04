import { platform } from '@/platform';
import { canZip, isZip, readZip, writeZip, type ZipEntryInput } from './zip';

/**
 * `.fateboard` file format v1 (decision Q17, owner 2026-12-01: a zip container). Inside:
 *   mimetype        `application/x-fateboard` (first, stored: the file says what it is)
 *   project.json    the project document (as saved before), with every embedded picture / sound replaced by
 *                   `fateboard-asset:assets/<hash>.<ext>`
 *   assets/…        the pictures and sounds as binary files (no base64: about a quarter smaller), each once
 * Older files (plain project JSON, single-board JSON) still open; a browser without CompressionStream saves
 * plain JSON.
 */
export const FATEBOARD_MIME = 'application/x-fateboard';
export const ASSET_PREFIX = 'fateboard-asset:';
const PROJECT_ENTRY = 'project.json';
/** smaller `data:` URLs stay inline (icons, tiny patterns) */
const MIN_ASSET_CHARS = 2048;

const enc = new TextEncoder();
const dec = new TextDecoder();

const EXT: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/webm': 'weba',
    'audio/mp4': 'm4a',
};
const MIME = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));
/** already compressed: deflating them again only costs time */
const STORED = new Set(['png', 'jpg', 'webp', 'gif', 'mp3', 'ogg', 'weba', 'm4a']);

function base64ToBytes(b64: string): Uint8Array {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function bytesToBase64(bytes: Uint8Array): string {
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK)
        bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
    return btoa(bin);
}

/** `data:<mime>;base64,<data>` → its bytes and mime, or null (not base64, or unknown type). */
function parseDataUrl(url: string): { mime: string; bytes: Uint8Array } | null {
    const m = /^data:([\w.+/-]+)(?:;[\w=.-]+)*;base64,/.exec(url);
    if (!m || !EXT[m[1]]) return null;
    try {
        return { mime: m[1], bytes: base64ToBytes(url.slice(m[0].length)) };
    } catch {
        return null;
    }
}

/** djb2 of the base64 text (cheap, and the same picture always gets the same name). */
function nameOf(text: string): string {
    let h1 = 5381;
    let h2 = 52711;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        h1 = ((h1 << 5) + h1 + c) | 0;
        h2 = ((h2 << 5) + h2 + c) | 0;
    }
    return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/** Walks a JSON value and replaces every string `fn` maps (returns a new tree). */
function mapStrings(value: unknown, fn: (s: string) => string): unknown {
    if (typeof value === 'string') return fn(value);
    if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value)) out[k] = mapStrings(v, fn);
        return out;
    }
    return value;
}

/** The project JSON text as `.fateboard` file bytes (a zip), or the text itself when zip is unavailable. */
export async function packProject(json: string): Promise<{ bytes: Uint8Array; zipped: boolean }> {
    if (!canZip()) return { bytes: enc.encode(json), zipped: false };
    const assets = new Map<string, Uint8Array>();
    const doc = mapStrings(JSON.parse(json), (s) => {
        if (s.length < MIN_ASSET_CHARS || !s.startsWith('data:')) return s;
        const parsed = parseDataUrl(s);
        if (!parsed) return s;
        const path = `assets/${nameOf(s)}.${EXT[parsed.mime]}`;
        if (!assets.has(path)) assets.set(path, parsed.bytes);
        return `${ASSET_PREFIX}${path}`;
    });
    const entries: ZipEntryInput[] = [
        { name: 'mimetype', data: enc.encode(FATEBOARD_MIME), compress: false },
        { name: PROJECT_ENTRY, data: enc.encode(JSON.stringify(doc)), compress: true },
        ...[...assets].map(([name, data]) => ({
            name,
            data,
            compress: !STORED.has(name.split('.').pop() ?? ''),
        })),
    ];
    return { bytes: await writeZip(entries), zipped: true };
}

/**
 * The JSON text inside a `.fateboard` file: a zip is unpacked (pictures back to `data:` URLs); anything else is
 * read as text (older files). Rejects on a damaged zip or a zip without a project.
 */
export async function unpackProject(bytes: Uint8Array): Promise<string> {
    if (!isZip(bytes)) return dec.decode(bytes);
    const files = await readZip(bytes);
    const project = files.get(PROJECT_ENTRY);
    if (!project) throw new Error('This file has no project in it.');
    const doc = mapStrings(JSON.parse(dec.decode(project)), (s) => {
        if (!s.startsWith(ASSET_PREFIX)) return s;
        const path = s.slice(ASSET_PREFIX.length);
        const data = files.get(path);
        const mime = MIME[path.split('.').pop() ?? ''];
        return data && mime ? `data:${mime};base64,${bytesToBase64(data)}` : s;
    });
    return JSON.stringify(doc);
}

/**
 * Packs the project and saves it through the platform (`@/platform`): a download of `<name>.fateboard` in the
 * browser; on the desktop, in place when the board came from a file, else the Save dialog (also for Save As).
 * Never throws: packing falls back to plain JSON. Resolves to whether it was saved.
 */
export async function saveProjectFile(
    json: string,
    o: { saveAs?: boolean; fileName?: string } = {},
): Promise<boolean> {
    let bytes: Uint8Array;
    let type = FATEBOARD_MIME;
    try {
        const packed = await packProject(json);
        bytes = packed.bytes;
        if (!packed.zipped) type = 'application/json';
    } catch (error) {
        console.error('[file] could not pack the project, saving plain JSON:', error);
        bytes = enc.encode(json);
        type = 'application/json';
    }
    const req = { bytes, suggestedName: o.fileName ?? 'drawing.fateboard', type };
    const files = platform().files;
    return o.saveAs ? files.saveAs(req) : files.save(req);
}

/** Save (the canvas slice's Save board). */
export const downloadProjectFile = (json: string) => saveProjectFile(json);
