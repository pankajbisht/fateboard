import { describe, expect, it } from 'vitest';
import { clearMask, drawIsolated, isolates } from '../layerIsolate';

/** A 2D context that records what is drawn where, with which composite mode (pixels: e2e/layers-v2.spec.ts). */
type Rec = { name: string; log: string[] };
const fakeCtx = (name: string, log: string[]) => {
    const ctx = {
        canvas: { width: 30, height: 10 },
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        fillStyle: '',
        save: () => {},
        restore: () => {
            ctx.globalCompositeOperation = 'source-over';
        },
        setTransform: () => {},
        fillRect: () => log.push(`${name}: fill ${ctx.globalCompositeOperation}`),
        drawImage: (el: Rec) => log.push(`${name} <- ${el.name} (${ctx.globalCompositeOperation})`),
    };
    return ctx as unknown as CanvasRenderingContext2D;
};
describe('isolated layers (Layers v2)', () => {
    it('mask strokes and strokes with their own blending need their layer alone', () => {
        expect(isolates({ layerMask: true } as never)).toBe(true);
        expect(isolates({ globalCompositeOperation: 'source-atop' } as never)).toBe(true);
        expect(isolates({ globalCompositeOperation: 'source-over' } as never)).toBe(false);
    });

    it('a mask is cut out of its own layer (destination-out), then the layer is drawn once', () => {
        const log: string[] = [];
        let n = 0;
        const take = () => {
            const name = `buffer${++n}`;
            const el = { name } as never;
            return { el, ctx: fakeCtx(name, log) };
        };
        const rendered: string[] = [];
        const obj = (label: string, extra: object = {}) =>
            ({ render: () => rendered.push(label), ...extra }) as never;
        drawIsolated(fakeCtx('page', log), [obj('art'), obj('mask', { layerMask: true })], {
            take,
            give: () => {},
            tint: false,
        });
        expect(rendered).toEqual(['art', 'mask']);
        expect(log).toEqual([
            'buffer1 <- buffer2 (destination-out)',
            'page <- buffer1 (source-over)',
        ]);
    });

    it('while the mask is painted it shows in red over the layer', () => {
        const log: string[] = [];
        let n = 0;
        const take = () => {
            const name = `buffer${++n}`;
            return { el: { name } as never, ctx: fakeCtx(name, log) };
        };
        drawIsolated(fakeCtx('page', log), [{ render: () => {}, layerMask: true } as never], {
            take,
            give: () => {},
            tint: true,
        });
        expect(log).toContain('buffer2: fill source-in');
        expect(log).toContain('buffer1 <- buffer2 (source-over)');
    });

    it('Delete mask removes only that layer mask strokes, as one undo step', () => {
        const objects = [
            { layerMask: true, layerId: 'a' },
            { layerMask: true, layerId: 'b' },
            { layerId: 'a' },
        ];
        let removed: unknown[] = [];
        let saved = 0;
        const n = clearMask(
            {
                canvas: {
                    getObjects: () => objects as never,
                    remove: (...o: unknown[]) => (removed = o),
                    requestRenderAll: () => {},
                },
                saveState: () => (saved += 1),
            },
            'a',
        );
        expect(n).toBe(1);
        expect(removed).toEqual([objects[0]]);
        expect(saved).toBe(1);
        expect(clearMask({ canvas: null }, 'a')).toBe(0);
    });
});
