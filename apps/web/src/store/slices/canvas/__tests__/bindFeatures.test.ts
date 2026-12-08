// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { bindCanvasFeatures } from '../bindFeatures';

describe('canvas feature bindings (BUG-244)', () => {
    it('releasing runs every disposer the binds returned', () => {
        const off = [vi.fn(), vi.fn(), vi.fn()];
        const release = bindCanvasFeatures(
            { bindPageLayers: () => off[0], bindDocument: () => off[1], bindComic: () => off[2] },
            {} as never,
        );
        release();
        for (const f of off) expect(f).toHaveBeenCalledTimes(1);
    });
});
