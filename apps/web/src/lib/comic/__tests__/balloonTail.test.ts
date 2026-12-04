// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { TAILED_BALLOONS, balloonPathD, tailTipOf } from '../balloonTail';
import { splitPolygon } from '../panelLayouts';

describe('draggable balloon tails (manga kit v2)', () => {
    it('an oval balloon points its tail at the tip', () => {
        const d = balloonPathD('balloon-speech', { x: 10, y: 140 })!;
        expect(d).toMatch(/^M [\d.]+ [\d.]+ A 50 42 0 1 1 [\d.]+ [\d.]+ L 10 140 Z$/);
    });

    it('a tip inside the balloon draws no tail', () => {
        expect(balloonPathD('balloon-speech', { x: 50, y: 40 })).not.toContain(' L ');
    });

    it('a box balloon puts its tail on the side the tip is past', () => {
        expect(balloonPathD('balloon-box', { x: 50, y: 130 })).toContain('L 50 130');
        expect(balloonPathD('balloon-box', { x: 160, y: 40 })).toContain('L 160 40');
        expect(balloonPathD('balloon-box', { x: 50, y: 40 })).not.toMatch(/L 50 40 /);
    });

    it('only the tailed balloons have tails; stored tips are checked', () => {
        expect(balloonPathD('balloon-thought', { x: 0, y: 0 })).toBeNull();
        expect(tailTipOf('balloon-speech', { x: 5, y: 6 })).toEqual({ x: 5, y: 6 });
        expect(tailTipOf('balloon-speech', { x: 'a' })).toEqual(
            TAILED_BALLOONS['balloon-speech'].tip,
        );
        expect(tailTipOf('nope', {})).toBeNull();
    });
});

describe('slanted panel cuts', () => {
    const box = [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 100 },
        { x: 0, y: 100 },
    ];
    it('splits a panel in two with a gutter between them', () => {
        const [a, b] = splitPolygon(box, 'vertical', 10, 0)!;
        expect(Math.max(...a.map((p) => p.x))).toBeCloseTo(95);
        expect(Math.min(...b.map((p) => p.x))).toBeCloseTo(105);
    });

    it('a slant tilts the cut: the pieces are no longer rectangles', () => {
        const [a] = splitPolygon(box, 'horizontal', 8, 0.5)!;
        const ys = a.filter((p) => p.y > 0).map((p) => p.y);
        expect(new Set(ys.map((y) => Math.round(y))).size).toBeGreaterThan(1);
    });

    it('a gutter wider than the panel leaves nothing', () => {
        expect(splitPolygon(box, 'vertical', 500, 0)).toBeNull();
    });
});
