/**
 * Frame-by-frame (cel) animation (ROADMAP F4 item 9c) on a real Fabric canvas bound to the Page layers slice:
 * a layer becomes frame-by-frame, objects go into the drawing at the playhead, new / copied / deleted drawings,
 * holds, and what the page saves.
 */
import * as fabric from 'fabric';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHarness, type Harness } from '@/test/sliceHarness';
import { serializeCanvas } from '@/lib/serialization';
import { celFilter, setCelTime } from '@/lib/canvas/cels';
import type { DocLayer } from '@/lib/canvas/docLayers';
import { createPageLayersSlice, type PageLayersSlice } from '../createPageLayersSlice';
import { createCelsSlice, type CelsSlice } from '../createCelsSlice';

type S = PageLayersSlice &
    CelsSlice & { canvas: fabric.Canvas; currentTime: number } & Record<string, unknown>;
let h: Harness<S>;
let canvas: fabric.Canvas;
let unbind: () => void;
const saveState = vi.fn();
const syncLayers = vi.fn();
const setAnimDuration = vi.fn((ms: number) => h.set({ animDuration: ms }));

const flush = () => Promise.resolve();
type O = fabric.Rect & { layerId?: string; celId?: string; animId?: string; id?: string };
const rect = (patch: Record<string, unknown> = {}) =>
    Object.assign(new fabric.Rect({ width: 10, height: 10 }), patch) as O;
const layers = () => (canvas as unknown as { docLayers: DocLayer[] }).docLayers;
const ink = () => layers().find((l) => l.id === h.get().activeLayerId)!;
const times = () => ink().cels!.map((c) => c.time);
const seek = (ms: number) => {
    h.set({ currentTime: ms });
    setCelTime(canvas, ms); // as applyTimelineAt does
};
/** The objects the board shows now. */
const shown = () => {
    const hide = celFilter(layers(), h.get().currentTime as number);
    return canvas.getObjects().filter((o) => !hide?.(o));
};

beforeEach(() => {
    canvas = new fabric.Canvas(document.createElement('canvas'), { renderOnAddRemove: false });
    h = createHarness<S>([createPageLayersSlice, createCelsSlice], {
        canvas,
        saveState,
        syncLayers,
        currentTime: 0,
        animFps: 25, // 40 ms frames
        animDuration: 2000,
        seek,
        pause: vi.fn(),
        setAnimDuration,
    });
    unbind = h.get().bindPageLayers(canvas);
    seek(0);
});
afterEach(() => {
    unbind();
    canvas.dispose();
    vi.clearAllMocks();
});

describe('cel layers', () => {
    it('make frame-by-frame: what the layer holds becomes drawing 1 at 0 (one undo step)', async () => {
        const a = rect();
        canvas.add(a);
        await flush();
        expect(h.get().makeCelLayer()).toBe(true);
        expect(ink().cels).toEqual([{ id: a.celId, time: 0 }]);
        expect(saveState).toHaveBeenCalledTimes(1);
        expect(h.get().makeCelLayer()).toBe(false); // already one
    });

    it('objects drawn go into the drawing at the playhead, which holds until the next one', async () => {
        h.get().makeCelLayer();
        const first = ink().cels![0].id;
        seek(600);
        const a = rect();
        canvas.add(a);
        expect(a.celId).toBe(first);
        expect(await h.get().addCel('blank')).toBe(true);
        expect(times()).toEqual([0, 600]); // mid-hold: at the playhead
        const b = rect();
        canvas.add(b);
        expect(b.celId).toBe(ink().cels![1].id);
        expect(shown()).toEqual([b]);
        seek(599);
        expect(shown()).toEqual([a]);
    });

    it('on a drawing start a new drawing goes right after it, the later ones move by the hold', async () => {
        h.get().makeCelLayer();
        seek(200);
        await h.get().addCel('blank'); // 0, 200
        seek(400);
        await h.get().addCel('blank'); // 0, 200, 400
        seek(200);
        h.get().setCelHold(3); // 120 ms
        await h.get().addCel('blank');
        expect(times()).toEqual([0, 200, 400, 520]);
        expect(h.get().currentTime).toBe(400);
    });

    it('past the end of the timeline, the timeline grows', async () => {
        h.get().makeCelLayer();
        h.set({ animDuration: 40 });
        seek(40);
        await h.get().addCel('blank'); // on the start? no: mid-hold at 40
        seek(40);
        await h.get().addCel('blank'); // on the start: one hold (2 frames) later = 120
        expect(times()).toEqual([0, 40, 120]);
        expect(setAnimDuration).toHaveBeenCalledWith(200);
    });

    it('duplicate: copies of the drawing shown, fresh ids, no animation, on the new drawing', async () => {
        const a = rect({ id: 'orig', animId: 'anim1', fill: '#123456' });
        canvas.add(a);
        h.get().makeCelLayer();
        seek(400);
        expect(await h.get().addCel('duplicate')).toBe(true);
        const copy = canvas.getObjects()[1] as O;
        expect(copy.fill).toBe('#123456');
        expect(copy.id).not.toBe('orig');
        expect(copy.animId).toBeUndefined();
        expect(copy.layerId).toBe(a.layerId);
        expect(copy.celId).toBe(ink().cels![1].id);
        expect(shown()).toEqual([copy]);
        expect(saveState).toHaveBeenCalledTimes(2); // make + duplicate
    });

    it('delete: the drawing shown and what is on it go; the one before holds longer', async () => {
        h.get().makeCelLayer();
        seek(200);
        await h.get().addCel('blank');
        const b = rect();
        canvas.add(b);
        expect(h.get().deleteCel()).toBe(true);
        expect(times()).toEqual([0]);
        expect(canvas.getObjects()).not.toContain(b);
    });

    it('lengths: one drawing (the later ones move), every drawing (expose on), never under a frame', async () => {
        h.get().makeCelLayer();
        for (const t of [200, 400]) {
            seek(t);
            await h.get().addCel('blank');
        }
        const [one] = ink().cels!;
        h.get().setCelLength(ink().id, one.id, 3);
        expect(times()).toEqual([0, 120, 320]);
        h.get().setCelLength(ink().id, one.id, 0);
        expect(times()).toEqual([0, 40, 240]);
        h.get().exposeCelsOn(2);
        expect(times()).toEqual([0, 80, 160]);
        expect(h.get().celHold).toBe(2);
        h.get().setCelHold(99);
        expect(h.get().celHold).toBe(12);
    });

    it('previous / next drawing move the playhead between drawing starts', async () => {
        h.get().makeCelLayer();
        seek(320);
        await h.get().addCel('blank');
        seek(100);
        h.get().goToCel(1);
        expect(h.get().currentTime).toBe(320);
        h.get().goToCel(1);
        expect(h.get().currentTime).toBe(320); // none after
        h.get().goToCel(-1);
        expect(h.get().currentTime).toBe(0);
    });

    it('before the first drawing, a new object starts a drawing at the playhead', () => {
        const id = h.get().activeLayerId!;
        (canvas as unknown as { docLayers: DocLayer[] }).docLayers = layers().map((l) =>
            l.id === id ? { ...l, cels: [{ id: 'later', time: 400 }] } : l,
        );
        seek(80);
        const a = rect();
        canvas.add(a);
        expect(times()).toEqual([80, 400]);
        expect(a.celId).toBe(ink().cels![0].id);
    });

    it('undo / page loads keep the drawing an object was saved with; locked layers take no drawing', async () => {
        h.get().makeCelLayer();
        seek(200);
        h.set({ _isRestoring: true });
        const a = rect({ layerId: h.get().activeLayerId, celId: 'saved' });
        canvas.add(a);
        expect(a.celId).toBe('saved');
        h.set({ _isRestoring: false });
        h.get().updatePageLayer(h.get().activeLayerId!, { locked: true });
        expect(await h.get().addCel('blank')).toBe(false);
        expect(h.get().deleteCel()).toBe(false);
    });

    it('the page saves the drawings and which drawing each object is on', async () => {
        h.get().makeCelLayer();
        const a = rect();
        canvas.add(a);
        const json = serializeCanvas(canvas) as {
            docLayers: DocLayer[];
            objects: { celId: string }[];
        };
        expect(json.docLayers[0].cels).toEqual(ink().cels);
        expect(json.objects[0].celId).toBe(a.celId);
    });

    it('does nothing on a layer that is not frame-by-frame', async () => {
        expect(await h.get().addCel('blank')).toBe(false);
        expect(h.get().deleteCel()).toBe(false);
        h.get().goToCel(1);
        expect(h.get().currentTime).toBe(0);
    });
});
