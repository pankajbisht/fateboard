import { Group, Path, Textbox } from 'fabric';
import { describe, expect, it, vi } from 'vitest';
import { normalizeTone } from '@/lib/comic/screentone';
import { setBalloonTail } from '../comicBalloonTail';
import { applyVerticalText } from '../comicVerticalText';

const SPEECH =
    'M 50 0 C 77.6 0 100 18.8 100 42 C 100 65.2 77.6 84 50 84 C 44.5 84 39.2 83.3 34.3 82 L 14 100 L 22.5 76.6 C 8.9 69 0 56.4 0 42 C 0 18.8 22.4 0 50 0 Z';

describe('balloon tail (manga kit v2)', () => {
    it('dragging the tip rebuilds the outline; the body stays where it was', () => {
        const box = new Path(SPEECH, { originX: 'center', originY: 'center', left: 0, top: 0 });
        box.set({ scaleX: 2.2, scaleY: 1.6 });
        const g = new Group([box]) as Group & {
            balloonType?: string;
            balloonTail?: unknown;
            __box?: Path;
        };
        Object.assign(g, { balloonType: 'balloon-speech', __box: box });
        g.setCoords();
        const before = g.getBoundingRect();
        expect(setBalloonTail(g as never, { x: 14, y: 160 })).toBe(true);
        const after = g.getBoundingRect();
        expect(g.balloonTail).toEqual({ x: 14, y: 160 });
        expect(after.top).toBeCloseTo(before.top, 0); // the body did not move
        expect(after.height).toBeGreaterThan(before.height + 50); // the tail is longer
        Object.assign(g, { balloonType: 'balloon-thought' });
        expect(setBalloonTail(g as never, { x: 0, y: 0 })).toBe(false);
    });
});

describe('vertical text (manga kit v2)', () => {
    it('turns selected texts vertical and back, keeping what was typed', () => {
        const t = new Textbox('あいう\nえお', { width: 200 });
        const refit = vi.fn();
        const canvas = { getActiveObjects: () => [t], requestRenderAll: () => {} } as never;
        expect(applyVerticalText(canvas, true, refit)).toBe(1);
        expect(t.text).toBe('えあ\nおい\n　う');
        expect(applyVerticalText(canvas, true, refit)).toBe(0); // already vertical
        expect(applyVerticalText(canvas, false, refit)).toBe(1);
        expect(t.text).toBe('あいう\nえお');
    });
});

describe('gradient tones', () => {
    it('keeps the fade settings, clamped', () => {
        expect(normalizeTone({ fade: 2, fadeAngle: -90 })).toMatchObject({
            fade: 1,
            fadeAngle: 270,
        });
        expect(normalizeTone({})).toMatchObject({ fade: 0, fadeAngle: 90 });
    });
});
