// @vitest-environment node
/**
 * Fight clips on the timeline (docs/COMBAT_PACK.md, owner decision Q1): at time t only the drawing for t shows,
 * held on the first frame before the start and on the last after the end; the over layer hides for zoom frames.
 */
import type { Canvas, FabricObject } from 'fabric';
import { describe, expect, it } from 'vitest';
import { applyClipsAt, clipFrameAt, clipsReady, clipTiming } from '../clips';

const kid = () => ({ visible: true }) as FabricObject;
function clipObject(count: number, extra: Record<string, unknown> = {}) {
    const kids = [kid(), ...Array.from({ length: count }, kid), kid()];
    const obj = {
        fightClip: {
            name: 'c',
            start: 1000,
            fps: 10,
            count,
            hits: [],
            first: 1,
            over: count + 1,
            fullFrom: count,
            ...extra,
        },
        getObjects: () => kids,
        set: () => undefined,
    } as unknown as FabricObject;
    return { obj, kids };
}
const canvasOf = (...objs: FabricObject[]) => ({ getObjects: () => objs }) as unknown as Canvas;

describe('fight clips', () => {
    it('reads the timing and refuses broken data', () => {
        expect(clipTiming({})).toBeNull();
        expect(clipTiming({ fightClip: { start: 0, fps: 0, count: 3, first: 0 } })).toBeNull();
        expect(clipTiming(clipObject(4).obj)).toMatchObject({
            start: 1000,
            fps: 10,
            count: 4,
            first: 1,
        });
    });

    it('picks the frame for a time, held before the start and after the end', () => {
        const c = clipTiming(clipObject(5).obj)!;
        expect(clipFrameAt(c, 0)).toBe(0);
        expect(clipFrameAt(c, 1000)).toBe(0);
        expect(clipFrameAt(c, 1250)).toBe(2);
        expect(clipFrameAt(c, 99_999)).toBe(4);
    });

    it('shows only the frame for t, keeps the place and the over layer, and reports a change once', () => {
        const { obj, kids } = clipObject(5);
        const canvas = canvasOf(obj);
        expect(applyClipsAt(canvas, 1250)).toBe(true);
        expect(kids.map((k) => k.visible)).toEqual([true, false, false, true, false, false, true]);
        expect(applyClipsAt(canvas, 1260)).toBe(false);
    });

    it('hides the over layer from the first whole (zoomed) frame', () => {
        const { obj, kids } = clipObject(5, { fullFrom: 3 });
        applyClipsAt(canvasOf(obj), 1350);
        expect(kids[6].visible).toBe(false);
        applyClipsAt(canvasOf(obj), 1050);
        expect(kids[6].visible).toBe(true);
    });
});

// 2026-12-04 (owner: "my animation hangs the screen"): a clip is one image painted from cached frames
describe('clips drawn as one image', () => {
    function rasterClip() {
        const shown: number[] = [];
        let ready = false;
        const obj = {
            fightClip: {
                name: 'c',
                start: 0,
                fps: 10,
                count: 4,
                hits: [],
                first: 0,
                over: -1,
                fullFrom: 4,
                raster: true,
            },
            getObjects: () => {
                throw new Error('a raster clip has no frame children to toggle');
            },
            __clipShow: (f: number) => {
                const changed = shown.at(-1) !== f;
                shown.push(f);
                return changed;
            },
            __clipReady: async () => {
                await new Promise((r) => setTimeout(r, 5));
                ready = true;
                return true;
            },
        } as unknown as FabricObject;
        return { obj, shown, ready: () => ready };
    }

    it('asks the clip to paint the frame for t, and reports a change only when it painted', () => {
        const { obj, shown } = rasterClip();
        expect(clipTiming(obj)?.raster).toBe(true);
        expect(applyClipsAt(canvasOf(obj), 250)).toBe(true);
        expect(applyClipsAt(canvasOf(obj), 260)).toBe(false);
        expect(shown).toEqual([2, 2]);
    });

    it('an export waits until every clip has all its frames', async () => {
        const a = rasterClip();
        const { obj: vector } = clipObject(3);
        await clipsReady(canvasOf(a.obj, vector));
        expect(a.ready()).toBe(true);
    });
});
