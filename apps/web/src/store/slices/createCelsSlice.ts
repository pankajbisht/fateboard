import type { Canvas, FabricObject } from 'fabric';
import {
    celIdOf,
    celTime,
    exposeOn,
    exposedCel,
    isCelLayer,
    newCelId,
    placeCel,
    setCelLength as lengthen,
    snapFrame,
    type Cel,
} from '@/lib/canvas/cels';
import { isLayerEditable, leafOrder, resolveLayerId, type DocLayer } from '@/lib/canvas/docLayers';
import { CUSTOM_PROPS } from '@/lib/serialization';
import type { SliceCreator } from '../types';

/**
 * Frame-by-frame (cel) animation (ROADMAP F4 item 9c). The drawings live on the page's layers (`cels` of a
 * leaf layer, lib/canvas/cels) and the objects drawn on them (`celId`), so the page's own undo, autosave and
 * file carry them: each action changes the canvas, then records one canvas history step (`saveState`). Which
 * drawing shows follows the timeline's playhead (`applyTimelineAt` sets the canvas time). Spread after the Page
 * layers slice.
 */
export interface CelsSlice {
    /** Frames a new drawing holds (on 1s, 2s, 3s…); Expose on sets it too. */
    celHold: number;
    setCelHold: (frames: number) => void;
    /** Turns a layer (default: the active one) into a frame-by-frame layer: what it holds becomes drawing 1. */
    makeCelLayer: (layerId?: string) => boolean;
    /**
     * A new drawing at the playhead, blank or a copy of the drawing shown there (between two drawing starts it
     * splits the hold; on a start it goes right after that drawing and the later ones move). The playhead goes to it.
     */
    addCel: (mode: 'blank' | 'duplicate', layerId?: string) => Promise<boolean>;
    /** Deletes the drawing at the playhead and what is drawn on it; the drawing before it holds longer. */
    deleteCel: (layerId?: string) => boolean;
    /** One drawing held `frames` frames; the drawings after it move with its end. */
    setCelLength: (layerId: string, celId: string, frames: number) => void;
    /** Every drawing of the layer held `frames` frames, from the first one (and new ones too). */
    exposeCelsOn: (frames: number, layerId?: string) => void;
    /** Playhead to the start of the previous / next drawing of the layer. */
    goToCel: (dir: -1 | 1, layerId?: string) => void;
    /** Page layers `object:added`: a new object on a frame-by-frame layer goes into the drawing at the playhead. */
    adoptCel: (o: FabricObject) => void;
}

export const CEL_HOLD_LIMITS = [1, 12] as const;

type LayerCanvas = Canvas & { docLayers?: DocLayer[] };
type Obj = FabricObject & Record<string, unknown>;
interface Peers {
    canvas?: LayerCanvas | null;
    activeLayerId?: string | null;
    currentTime: number;
    animFps: number;
    animDuration: number;
    seek: (ms: number) => void;
    pause: () => void;
    setAnimDuration: (ms: number) => void;
    saveState?: (immediate?: boolean) => void;
    syncLayers?: () => void;
    _isRestoring?: boolean;
    isPageSwitching?: boolean;
}

const makeObjectId = () => `l_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export const createCelsSlice: SliceCreator<CelsSlice> = (set, get) => {
    const peers = () => get() as CelsSlice & Peers;
    const frameMs = () => 1000 / (peers().animFps || 24);

    /** The bound canvas and a cel layer (default: the active one), or null. */
    const target = (layerId?: string) => {
        const c = peers().canvas;
        const id = layerId ?? peers().activeLayerId;
        const layer = c?.docLayers?.find((l) => l.id === id);
        return c && isCelLayer(layer) ? { c, layer, layers: c.docLayers ?? [] } : null;
    };

    const withCels = (layers: DocLayer[], id: string, cels: Cel[]) =>
        layers.map((l) => (l.id === id ? { ...l, cels } : l));

    /** New layers on the canvas (its setter mirrors them), repaint, one canvas undo step. */
    const commit = (c: LayerCanvas, layers: DocLayer[], history = true) => {
        c.docLayers = layers;
        c.requestRenderAll();
        peers().syncLayers?.();
        if (history) peers().saveState?.();
    };

    const drawnOn = (c: LayerCanvas, layer: DocLayer, cel: Cel) =>
        (c.getObjects() as Obj[]).filter((o) => o.layerId === layer.id && celIdOf(o) === cel.id);

    /** Copies of the objects, fresh ids, no animation (a new drawing starts still). */
    const copiesOf = async (objs: Obj[]) => {
        const out: Obj[] = [];
        for (const o of objs) {
            const copy = (await o.clone([...CUSTOM_PROPS])) as Obj;
            copy.id = makeObjectId();
            delete copy.animId;
            delete copy.linkId;
            out.push(copy);
        }
        return out;
    };

    return {
        celHold: 2,
        setCelHold: (frames) => {
            if (!Number.isFinite(frames)) return;
            const [lo, hi] = CEL_HOLD_LIMITS;
            set({ celHold: Math.round(Math.min(hi, Math.max(lo, frames))) });
        },

        makeCelLayer: (layerId) => {
            const c = peers().canvas;
            const id = layerId ?? peers().activeLayerId;
            const layers = c?.docLayers ?? [];
            const layer = layers.find((l) => l.id === id);
            if (!c || !layer || layer.kind !== 'layer' || layer.cels) return false;
            const first: Cel = { id: newCelId(), time: 0 };
            const fallback = leafOrder(layers)[0] ?? '';
            for (const o of c.getObjects() as Obj[])
                if (resolveLayerId(o, layers, fallback) === layer.id) {
                    o.layerId = layer.id;
                    o.celId = first.id;
                }
            commit(c, withCels(layers, layer.id, [first]));
            return true;
        },

        addCel: async (mode, layerId) => {
            const hit = target(layerId);
            if (!hit || !isLayerEditable(hit.layers, hit.layer.id)) return false;
            const p = peers();
            p.pause();
            const t = snapFrame(p.currentTime, p.animFps);
            const from = exposedCel(hit.layer.cels, p.currentTime);
            // copies first: nothing changes if one fails
            const copies =
                mode === 'duplicate' && from ? await copiesOf(drawnOn(hit.c, hit.layer, from)) : [];
            const now = target(hit.layer.id);
            if (!now) return false;
            const holdMs = p.celHold * frameMs();
            const { cel, cels } = placeCel(now.layer.cels, t, holdMs);
            if (cel.time > p.animDuration) p.setAnimDuration(cel.time + holdMs);
            commit(now.c, withCels(now.layers, now.layer.id, cels), false);
            p.seek(cel.time); // the new drawing is the one shown: what is added now goes on it
            for (const copy of copies) {
                copy.layerId = now.layer.id;
                copy.celId = cel.id;
                now.c.add(copy);
            }
            now.c.requestRenderAll();
            p.syncLayers?.();
            p.saveState?.();
            return true;
        },

        deleteCel: (layerId) => {
            const hit = target(layerId);
            if (!hit || !isLayerEditable(hit.layers, hit.layer.id)) return false;
            const cel = exposedCel(hit.layer.cels, peers().currentTime);
            if (!cel) return false;
            const objs = drawnOn(hit.c, hit.layer, cel);
            if (objs.some((o) => hit.c.getActiveObjects().includes(o))) hit.c.discardActiveObject();
            if (objs.length) hit.c.remove(...objs);
            const cels = hit.layer.cels.filter((x) => x.id !== cel.id);
            commit(hit.c, withCels(hit.layers, hit.layer.id, cels));
            return true;
        },

        setCelLength: (layerId, celId, frames) => {
            const hit = target(layerId);
            if (!hit || !Number.isFinite(frames)) return;
            const f = frameMs();
            const cels = lengthen(hit.layer.cels, celId, Math.round(frames) * f, f);
            if (cels !== hit.layer.cels) commit(hit.c, withCels(hit.layers, hit.layer.id, cels));
        },

        exposeCelsOn: (frames, layerId) => {
            get().setCelHold(frames);
            const hit = target(layerId);
            if (!hit || hit.layer.cels.length < 2) return;
            const cels = exposeOn(hit.layer.cels, peers().celHold * frameMs());
            if (cels.some((c, i) => c.time !== hit.layer.cels[i].time))
                commit(hit.c, withCels(hit.layers, hit.layer.id, cels));
        },

        goToCel: (dir, layerId) => {
            const hit = target(layerId);
            if (!hit) return;
            const t = peers().currentTime;
            const starts = hit.layer.cels.map((c) => c.time);
            const to =
                dir < 0
                    ? starts.filter((s) => s < t - 0.5).at(-1)
                    : starts.find((s) => s > t + 0.5);
            if (to === undefined) return;
            peers().pause();
            peers().seek(to);
        },

        adoptCel: (o) => {
            const p = peers();
            const c = p.canvas;
            if (!c || p._isRestoring || p.isPageSwitching || o.canvas !== c) return;
            const layers = c.docLayers ?? [];
            const layer = layers.find((l) => l.id === (o as Obj).layerId);
            if (!isCelLayer(layer)) return;
            const t = celTime(c);
            const shown = exposedCel(layer.cels, t);
            if (shown) {
                (o as Obj).celId = shown.id;
                return;
            }
            // before the first drawing: a new one starts here (part of the add's own undo step)
            const { cel, cels } = placeCel(layer.cels, t, 0);
            (o as Obj).celId = cel.id;
            c.docLayers = withCels(layers, layer.id, cels);
        },
    };
};
