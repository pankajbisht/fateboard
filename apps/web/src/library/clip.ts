/**
 * Clipboard items (docs/LIBRARY.md L2): what the Library panel's Clipboard collects automatically: saved
 * characters and scenes, imported props, and Ctrl+C / Ctrl+X on the canvas. Pure domain (no React, Fabric or
 * store), like `src/props`.
 */
export type ClipKind = 'character' | 'scene' | 'prop' | 'objects';

export const CLIP_KINDS: readonly { id: ClipKind; label: string; plural: string }[] = [
    { id: 'character', label: 'Character', plural: 'Characters' },
    { id: 'scene', label: 'Scene', plural: 'Scenes' },
    { id: 'prop', label: 'Prop', plural: 'Props' },
    { id: 'objects', label: 'Objects', plural: 'Objects' },
];

/** Canvas objects (a selection), as Fabric JSON. */
export interface ClipObjects {
    /** Fabric `toObject` of the copied object or selection */
    json: Record<string, unknown>;
    width: number;
    height: number;
}

export interface ClipItem {
    v: 1;
    id: string;
    kind: ClipKind;
    name: string;
    /** ms since 1970: newest first */
    createdAt: number;
    pinned: boolean;
    /** the same thing pushed again moves to the top instead of adding a copy */
    key: string;
    /** small PNG data URL (objects only; the others draw from their data) */
    thumb?: string;
    /** character → Character JSON, scene → Scene JSON, prop → `{ propId }`, objects → ClipObjects */
    data: unknown;
}

/** What a capture hands to `pushClip` (id, time and pin are filled in). */
export type ClipInput = Pick<ClipItem, 'kind' | 'name' | 'key' | 'data'> & { thumb?: string };

export const MAX_UNPINNED = 30;
export const MAX_CLIPS = 200;
export const MAX_THUMB_CHARS = 64 * 1024;

const KINDS = new Set<string>(CLIP_KINDS.map((k) => k.id));

export function newClipId(): string {
    return `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** A stable short hash of some text (djb2), for content keys. */
export function hashText(text: string): string {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
}

/** A stored item, checked; null for anything this app cannot use (it stays in storage untouched). */
export function parseClip(raw: unknown): ClipItem | null {
    const x = raw as Partial<ClipItem> | null;
    if (!x || typeof x !== 'object' || x.v !== 1) return null;
    if (typeof x.id !== 'string' || typeof x.key !== 'string' || typeof x.name !== 'string')
        return null;
    if (typeof x.kind !== 'string' || !KINDS.has(x.kind) || x.data === undefined) return null;
    return {
        v: 1,
        id: x.id,
        kind: x.kind,
        name: x.name.slice(0, 120),
        createdAt: typeof x.createdAt === 'number' ? x.createdAt : 0,
        pinned: x.pinned === true,
        key: x.key,
        ...(typeof x.thumb === 'string' && x.thumb.length <= MAX_THUMB_CHARS
            ? { thumb: x.thumb }
            : {}),
        data: x.data,
    };
}

/** Newest first; pinned ones are kept, unpinned ones beyond the newest 30 dropped, never more than 200. */
export function trimClips(list: readonly ClipItem[]): ClipItem[] {
    const sorted = [...list].sort((a, b) => b.createdAt - a.createdAt);
    let unpinned = 0;
    return sorted.filter((c) => c.pinned || ++unpinned <= MAX_UNPINNED).slice(0, MAX_CLIPS);
}

/** Adds `input` on top. The same key moves the existing item to the top (its id and pin are kept). */
export function addClip(list: readonly ClipItem[], input: ClipInput, now = Date.now()): ClipItem[] {
    const same = list.find((c) => c.key === input.key);
    const item: ClipItem = {
        v: 1,
        id: same?.id ?? newClipId(),
        pinned: same?.pinned ?? false,
        createdAt: now,
        kind: input.kind,
        name: input.name.slice(0, 120) || 'Untitled',
        key: input.key,
        ...(input.thumb && input.thumb.length <= MAX_THUMB_CHARS ? { thumb: input.thumb } : {}),
        data: input.data,
    };
    return trimClips([item, ...list.filter((c) => c.key !== input.key)]);
}

/** Search (name) and kind filter; pinned items first, then newest first. */
export function filterClips(
    list: readonly ClipItem[],
    query: string,
    kind: ClipKind | 'all',
): ClipItem[] {
    const q = query.trim().toLowerCase();
    return list
        .filter(
            (c) => (kind === 'all' || c.kind === kind) && (!q || c.name.toLowerCase().includes(q)),
        )
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
}

/** The drag payload type of a Library card (its clip id). */
export const CLIP_DRAG_TYPE = 'application/x-fate-clip';
