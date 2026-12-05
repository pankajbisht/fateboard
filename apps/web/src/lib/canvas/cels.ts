/**
 * Frame-by-frame (cel) layers (ROADMAP F4 item 9c). A leaf layer with `cels` is a cel layer: each cel is one
 * drawing, shown from its `time` until the next cel starts (the last one holds to the end); before the first cel
 * the layer shows nothing. Objects on the layer belong to a cel through `celId` (a saved custom prop). The layer
 * compositor leaves out the objects whose cel is not exposed at the canvas's time (board, hit testing and every
 * export), without touching the objects, so nothing about a hidden drawing is ever saved differently. An object
 * whose `celId` names no cel of its layer is always shown. Pure data and helpers, no Fabric.
 */
import type { DocLayer } from './docLayers';

export interface Cel {
    id: string;
    /** ms; whole numbers, one cel per time */
    time: number;
}

/** True = the object is on a cel layer and its drawing is not exposed now. */
export type CelFilter = (o: object) => boolean;

export const newCelId = () =>
    `C${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const isCelLayer = (l: DocLayer | undefined): l is DocLayer & { cels: Cel[] } =>
    !!l && l.kind === 'layer' && Array.isArray(l.cels);

const stringProp = (o: object, key: string) => {
    const v = (o as Record<string, unknown>)[key];
    return typeof v === 'string' ? v : undefined;
};
export const celIdOf = (o: object) => stringProp(o, 'celId');

/** A safe cel list from anything: unique ids, whole ms ≥ 0, by time, one cel per time. Undefined = not a cel layer. */
export function normalizeCels(input: unknown): Cel[] | undefined {
    if (!Array.isArray(input)) return undefined;
    const ids = new Set<string>();
    const times = new Set<number>();
    const out: Cel[] = [];
    for (const raw of input) {
        if (!raw || typeof raw !== 'object') continue;
        const { id, time } = raw as Record<string, unknown>;
        if (typeof id !== 'string' || !id || ids.has(id)) continue;
        if (typeof time !== 'number' || !Number.isFinite(time) || time < 0) continue;
        const t = Math.round(time);
        if (times.has(t)) continue;
        ids.add(id);
        times.add(t);
        out.push({ id, time: t });
    }
    return out.sort((a, b) => a.time - b.time);
}

/** Index of the cel exposed at `t` (the last one that starts by then), or -1 before the first. */
export function exposedIndex(cels: readonly Cel[], t: number): number {
    let lo = 0;
    let hi = cels.length - 1;
    let at = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        // half a ms of slack: cel times are whole ms, a playing clock is not
        if (cels[mid].time <= t + 0.5) {
            at = mid;
            lo = mid + 1;
        } else hi = mid - 1;
    }
    return at;
}

export const exposedCel = (cels: readonly Cel[], t: number): Cel | null =>
    cels[exposedIndex(cels, t)] ?? null;

/** `t` on the frame grid (whole ms). */
export const snapFrame = (t: number, fps: number) => {
    const frame = 1000 / fps;
    return Math.max(0, Math.round(Math.round(t / frame) * frame));
};

/* ══════════════════════════════ Exposure at a time ══════════════════════════════ */

const exposureCache = new WeakMap<
    DocLayer[],
    { celLayers: (DocLayer & { cels: Cel[] })[]; key: string; filter: CelFilter | null }
>();

/**
 * Which objects the cel layers hide at `t`, or null when the page has no cel layer (the compositor's fast path).
 * Cached per layer list and exposure, so a playing board builds it once per drawing change.
 */
export function celFilter(layers: DocLayer[], t: number): CelFilter | null {
    let hit = exposureCache.get(layers);
    if (!hit) {
        hit = { celLayers: layers.filter(isCelLayer), key: '', filter: null };
        exposureCache.set(layers, hit);
        if (!hit.celLayers.length) return null;
    }
    const { celLayers } = hit;
    if (!celLayers.length) return null;
    const idx = celLayers.map((l) => exposedIndex(l.cels, t));
    const key = idx.join();
    if (hit.filter && hit.key === key) return hit.filter;
    const byLayer = new Map<string, { ids: Set<string>; current: string | null }>();
    celLayers.forEach((l, i) =>
        byLayer.set(l.id, {
            ids: new Set(l.cels.map((c) => c.id)),
            current: l.cels[idx[i]]?.id ?? null,
        }),
    );
    const filter: CelFilter = (o) => {
        const layerId = stringProp(o, 'layerId');
        const e = layerId === undefined ? undefined : byLayer.get(layerId);
        if (!e) return false;
        const cel = celIdOf(o);
        return cel !== undefined && e.ids.has(cel) && cel !== e.current;
    };
    hit.key = key;
    hit.filter = filter;
    return filter;
}

/** The time each canvas was last posed at (`applyTimelineAt`): the board's playhead, or an export frame. */
const clock = new WeakMap<object, number>();
export const setCelTime = (canvas: object, t: number) => void clock.set(canvas, t);
export const celTime = (canvas: object) => clock.get(canvas) ?? 0;

/* ══════════════════════════════ Editing ══════════════════════════════ */

const sorted = (cels: Cel[]) => [...cels].sort((a, b) => a.time - b.time);

/**
 * Where a new drawing goes. Between two drawing starts (or before the first): at `t`, splitting the hold. On a
 * drawing's start: right after that drawing, `holdMs` long; the drawings after it move later by `holdMs`.
 */
export function placeCel(cels: Cel[], t: number, holdMs: number, id = newCelId()) {
    const at = Math.round(t);
    const i = exposedIndex(cels, at);
    const cur = cels[i];
    if (!cur || cur.time !== at) {
        const cel = { id, time: at };
        return { cel, cels: sorted([...cels, cel]) };
    }
    const next = cels[i + 1];
    const cel = { id, time: next ? next.time : cur.time + Math.round(holdMs) };
    const moved = cels.map((c, j) => (j > i ? { ...c, time: c.time + Math.round(holdMs) } : c));
    return { cel, cels: sorted([...moved, cel]) };
}

/** One drawing held `ms` long (at least `minMs`); the drawings after it move with its end. The last one holds to the end. */
export function setCelLength(cels: Cel[], id: string, ms: number, minMs: number): Cel[] {
    const i = cels.findIndex((c) => c.id === id);
    if (i < 0 || i === cels.length - 1) return cels;
    const delta = Math.round(Math.max(minMs, ms)) - (cels[i + 1].time - cels[i].time);
    if (!delta) return cels;
    return cels.map((c, j) => (j > i ? { ...c, time: c.time + delta } : c));
}

/** Every drawing held `ms` long, from the first one's start (on 1s, 2s, 3s…). */
export function exposeOn(cels: Cel[], ms: number): Cel[] {
    if (!cels.length) return cels;
    const start = cels[0].time;
    return cels.map((c, i) => ({ ...c, time: start + Math.round(i * ms) }));
}

/** Start and end (the next start, or `end`) of each drawing. */
export const celSpans = (cels: Cel[], end: number) =>
    cels.map((cel, i) => ({
        cel,
        start: cel.time,
        end: Math.max(cel.time, cels[i + 1]?.time ?? end),
    }));
