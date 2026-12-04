import { describe, expect, it } from 'vitest';
import { seeded } from './seededRandom';

describe('seeded', () => {
    it('gives the same sequence for the same seed', () => {
        const a = seeded(42);
        const b = seeded(42);
        expect(Array.from({ length: 5 }, () => a())).toEqual(Array.from({ length: 5 }, () => b()));
    });

    it('gives a different sequence for a different seed', () => {
        expect(seeded(1)()).not.toBe(seeded(2)());
    });

    it('treats seed 0 like any other seed (never a stuck generator)', () => {
        const r = seeded(0);
        expect(new Set(Array.from({ length: 10 }, () => r())).size).toBe(10);
    });

    it('keeps every helper inside its bounds', () => {
        const r = seeded(7);
        for (let i = 0; i < 500; i++) {
            const n = r();
            expect(n).toBeGreaterThanOrEqual(0);
            expect(n).toBeLessThan(1);
            const x = r.range(-3, 5);
            expect(x).toBeGreaterThanOrEqual(-3);
            expect(x).toBeLessThan(5);
            const k = r.int(2, 4);
            expect([2, 3, 4]).toContain(k);
            expect(['a', 'b']).toContain(r.pick(['a', 'b']));
            expect(typeof r.chance(0.5)).toBe('boolean');
        }
    });

    it('respects the chance edges', () => {
        const r = seeded(3);
        expect(Array.from({ length: 50 }, () => r.chance(0)).some(Boolean)).toBe(false);
        expect(Array.from({ length: 50 }, () => r.chance(1)).every(Boolean)).toBe(true);
    });
});
