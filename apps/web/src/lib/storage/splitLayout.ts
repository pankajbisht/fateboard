/**
 * The autosave layout since 2026-12-08 (BUG-164, BUG-239): every page and every large `data:` string
 * (photos, thumbnails) under its own content key, and one small index under `SPLIT_KEY` that lists them.
 * A save writes only what changed, and a photo used many times is stored once.
 *
 * Crash safety: content keys are written first and never changed, the index last (one write, the commit),
 * and only then are unused keys deleted. A save that dies half-way leaves the previous board whole.
 */
import type { KeyValueBackend } from './types';
import type { ProjectDoc } from './projectStorage';

export const SPLIT_KEY = 'project.v2';
/** Shorter `data:` strings stay inside their page: a key of their own would not pay. */
export const ASSET_MIN_CHARS = 10_000;

type Index = Omit<ProjectDoc, 'pages'> & { pages: string[]; keys: string[] };
type Ref = { key: string; keys: string[] };
type AssetMark = { $fbAsset: string };

const isMark = (v: unknown): v is AssetMark =>
    !!v && typeof v === 'object' && typeof (v as AssetMark).$fbAsset === 'string';

export const isIndex = (raw: unknown): raw is Index =>
    !!raw &&
    typeof raw === 'object' &&
    Array.isArray((raw as Index).pages) &&
    Array.isArray((raw as Index).keys);

/** A key from the content, so equal content is stored once. */
async function contentKey(kind: 'page' | 'asset', text: string): Promise<string> {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const hex = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
    return `${SPLIT_KEY}.${kind}.${hex}`;
}

/** `value` with `swap` applied to every node; unchanged branches are returned as they are. */
function mapTree(value: unknown, swap: (v: unknown) => unknown): unknown {
    const swapped = swap(value);
    if (swapped !== value || !value || typeof value !== 'object') return swapped;
    let changed = false;
    const entries = Object.entries(value).map(([k, v]) => {
        const next = mapTree(v, swap);
        if (next !== v) changed = true;
        return [k, next] as const;
    });
    if (!changed) return value;
    return Array.isArray(value) ? entries.map(([, v]) => v) : Object.fromEntries(entries);
}

export function createSplitLayout() {
    /** Pages are replaced, never edited, so an unchanged page is not hashed or written again. */
    const refs = new WeakMap<object, Ref>();
    /** One write or clear at a time: two at once could delete a part the other one lists. */
    let queue: Promise<unknown> = Promise.resolve();
    const inTurn = <T>(task: () => Promise<T>): Promise<T> => {
        const next = queue.then(task, task);
        queue = next.catch(() => undefined);
        return next;
    };

    const writePage = async (
        backend: KeyValueBackend,
        page: unknown,
        stored: Set<string>,
    ): Promise<Ref> => {
        const known = page && typeof page === 'object' ? refs.get(page) : undefined;
        if (known && known.keys.every((k) => stored.has(k))) return known;

        const assets = new Set<string>();
        const large = (v: unknown): v is string =>
            typeof v === 'string' && v.length >= ASSET_MIN_CHARS && v.startsWith('data:');
        mapTree(page, (v) => (large(v) ? (assets.add(v), v) : v));
        const names = new Map<string, string>();
        for (const data of assets) names.set(data, await contentKey('asset', data));
        const light = mapTree(page, (v) => (large(v) ? { $fbAsset: names.get(v)! } : v));
        const key = await contentKey('page', JSON.stringify(light) ?? '');

        for (const [data, name] of names) if (!stored.has(name)) await backend.set(name, data);
        if (!stored.has(key)) await backend.set(key, light);
        const ref = { key, keys: [key, ...names.values()] };
        if (page && typeof page === 'object') refs.set(page, ref);
        return ref;
    };

    const readIndex = async (backend: KeyValueBackend): Promise<Index | null> => {
        const raw = await backend.get(SPLIT_KEY);
        return isIndex(raw) ? raw : null;
    };

    /** Deletes what only `old` used; a failure leaves a few unused keys, never a broken board. */
    const drop = async (backend: KeyValueBackend, old: string[], keep: Set<string>) => {
        try {
            for (const key of old) if (!keep.has(key)) await backend.delete(key);
        } catch (error) {
            console.error('[storage] could not delete unused parts', error);
        }
    };

    const write = async (backend: KeyValueBackend, doc: ProjectDoc): Promise<void> => {
        // read each time: another tab may have saved, and deleted keys, in between
        const before = (await readIndex(backend))?.keys ?? [];
        const stored = new Set(before);
        const pages: Ref[] = [];
        for (const page of doc.pages) {
            const ref = await writePage(backend, page, stored);
            ref.keys.forEach((k) => stored.add(k));
            pages.push(ref);
        }
        const keys = new Set(pages.flatMap((p) => p.keys));
        const index: Index = { ...doc, pages: pages.map((p) => p.key), keys: [...keys] };
        await backend.set(SPLIT_KEY, index);
        await drop(backend, before, keys);
    };

    return {
        write: (backend: KeyValueBackend, doc: ProjectDoc) => inTurn(() => write(backend, doc)),

        /** The saved project, or null. Rejects when a part is missing: never open half a board. */
        async read(backend: KeyValueBackend): Promise<ProjectDoc | null> {
            const index = await readIndex(backend);
            if (!index) return null;
            const part = async (key: string) => {
                const value = await backend.get(key);
                if (value === undefined) throw new Error(`[storage] missing part ${key}`);
                return value;
            };
            const assets = new Map<string, unknown>();
            for (const key of index.keys)
                if (key.startsWith(`${SPLIT_KEY}.asset.`)) assets.set(key, await part(key));
            const pages: unknown[] = [];
            for (const key of index.pages)
                pages.push(
                    mapTree(await part(key), (v) => (isMark(v) ? assets.get(v.$fbAsset) : v)),
                );
            const { keys: _keys, ...doc } = index;
            return { ...doc, pages };
        },

        clear: (backend: KeyValueBackend) =>
            inTurn(async () => {
                const index = await readIndex(backend);
                await backend.delete(SPLIT_KEY);
                await drop(backend, index?.keys ?? [], new Set());
            }),
    };
}
