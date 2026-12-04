import { describe, expect, it } from 'vitest';
import { spacingSnap } from '../spacingSnap';

const box = (left: number, top = 0, width = 100, height = 50) => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    cx: left + width / 2,
    cy: top + height / 2,
});
const rect = (left: number, top = 0) => ({ left, top, width: 100, height: 50 }) as never;

describe('equal-spacing snap', () => {
    it('continues a row with the same gap, after it and before it', () => {
        const row = [box(0), box(140)]; // gap 40
        const after = spacingSnap('x', rect(276), row, 8)!;
        expect(after.delta).toBe(4);
        expect(after.guides.map((g) => [g.from, g.to])).toEqual([
            [100, 140],
            [240, 280],
        ]);
        expect(spacingSnap('x', rect(-143), row, 8)!.delta).toBe(3);
    });

    it('stops halfway between two neighbours, with both gaps shown', () => {
        const snap = spacingSnap('x', rect(153), [box(0), box(300)], 8)!;
        expect(snap.delta).toBe(-3);
        expect(snap.guides.map((g) => g.to! - g.from!)).toEqual([50, 50]);
    });

    it('works down a column, ignores objects of other rows, and only within the threshold', () => {
        expect(spacingSnap('y', rect(0, 147), [box(0, 0), box(0, 75)], 8)!.delta).toBe(3);
        expect(spacingSnap('x', rect(276), [box(0), box(140, 500)], 8)).toBeNull();
        expect(spacingSnap('x', rect(260), [box(0), box(140)], 8)).toBeNull();
        expect(spacingSnap('x', rect(50), [box(0)], 8)).toBeNull();
    });
});
