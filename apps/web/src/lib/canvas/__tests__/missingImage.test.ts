/**
 * BUG-159 (owner 2026-12-05: placeholder + embedded template photos): an image that cannot load used to vanish from
 * the page (Fabric's `enlivenObjects` drops failed objects), and the next autosave saved the page without it. Now it
 * loads as a placeholder of the same size and place that saves exactly what it was loaded from.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FabricImage, StaticCanvas, util } from 'fabric';
import { installMissingImages, missingSourceOf } from '../missingImage';

const BROKEN = 'https://example.invalid/photo.jpg';

// jsdom never loads an image: make every address fail the way an offline or deleted file does
const srcDescriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
beforeAll(() => {
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        get: srcDescriptor.get,
        set(this: HTMLImageElement, value: string) {
            srcDescriptor.set!.call(this, value);
            if (value) queueMicrotask(() => this.onerror?.(new Event('error')));
        },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    installMissingImages();
});
afterAll(() => {
    Object.defineProperty(HTMLImageElement.prototype, 'src', srcDescriptor);
    vi.restoreAllMocks();
});

const photo = {
    type: 'Image',
    version: '7.4.0',
    src: BROKEN,
    left: 30,
    top: 40,
    width: 200,
    height: 120,
    scaleX: 0.5,
    scaleY: 0.5,
    angle: 15,
    opacity: 0.8,
    originX: 'left',
    originY: 'top',
    cropX: 10,
    cropY: 5,
    filters: [{ type: 'Grayscale', mode: 'average' }],
    crossOrigin: 'anonymous',
    layerId: 'photo-1',
};

describe('an image that cannot load (BUG-159)', () => {
    it('stays on the page as a placeholder of the same size and place', async () => {
        const canvas = new StaticCanvas(undefined, { width: 400, height: 300 });
        await canvas.loadFromJSON({ objects: [{ type: 'Rect', width: 10, height: 10 }, photo] });
        const objects = canvas.getObjects();
        expect(objects.map((o) => o.type)).toEqual(['rect', 'image']);
        const img = objects[1] as FabricImage;
        expect(missingSourceOf(img)).toBe(BROKEN);
        expect([img.left, img.top, img.width, img.height, img.scaleX, img.angle]).toEqual([
            30, 40, 200, 120, 0.5, 15,
        ]);
        expect(img.getElement()).toBeInstanceOf(HTMLCanvasElement);
        expect(img.getSrc()).toBe(BROKEN);
        canvas.dispose();
    });

    it('saves what it was loaded from (source, filters, crop), with its new place once moved', async () => {
        const [img] = await util.enlivenObjects<FabricImage>([photo]);
        img.set({ left: 99 });
        const saved = img.toObject(['layerId'] as never) as unknown as Record<string, unknown>;
        expect(saved).toMatchObject({
            type: 'Image',
            src: BROKEN,
            left: 99,
            top: 40,
            cropX: 10,
            cropY: 5,
            filters: photo.filters,
            crossOrigin: 'anonymous',
            layerId: 'photo-1',
        });
        // the save loads again the same way (and becomes the real photo once the address works)
        const [again] = await util.enlivenObjects<FabricImage>([saved]);
        expect(missingSourceOf(again)).toBe(BROKEN);
        expect(again.left).toBe(99);
    });

    it('a cancelled load is still cancelled, not turned into a placeholder', async () => {
        const controller = new AbortController();
        controller.abort();
        await expect(
            FabricImage.fromObject(photo as never, { signal: controller.signal }),
        ).rejects.toThrow();
    });

    it('installing twice patches once', async () => {
        const once = FabricImage.fromObject;
        installMissingImages();
        expect(FabricImage.fromObject).toBe(once);
    });
});
