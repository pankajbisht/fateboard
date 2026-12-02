// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DabWalker } from '../dabs';
import { DEFAULT_STAMP, STAMP_FILE_BASE, resolveStamp, stampParamsDiff } from '../stampParams';
import { packOrient, withOrient } from '../StampStroke';

describe('stroke params as a difference (P7)', () => {
    it('the file base is frozen and equals the defaults of 2026-12-01', () => {
        expect(Object.isFrozen(STAMP_FILE_BASE)).toBe(true);
        expect({ ...STAMP_FILE_BASE }).toEqual(DEFAULT_STAMP);
    });

    it('a default stroke saves {}; diff then resolve gives the same params (the undo invariant)', () => {
        expect(stampParamsDiff(resolveStamp({}, STAMP_FILE_BASE))).toEqual({});
        const p = resolveStamp({ hardness: 0.2, tip: 'square', penAngle: true }, STAMP_FILE_BASE);
        const diff = stampParamsDiff(p);
        expect(diff).toEqual({ hardness: 0.2, tip: 'square', penAngle: true });
        expect(resolveStamp(diff, STAMP_FILE_BASE)).toEqual(p);
    });
});

describe('pen tilt and turn on strokes (2026-12-01)', () => {
    const pts = [
        { x: 0, y: 0, p: 1, t: 0, a: 90, l: 0.5 },
        { x: 10, y: 0, p: 1, t: 10 },
    ];
    it('packs [angle, tilt] per sample, nothing for a mouse stroke, and reads it back', () => {
        expect(packOrient([{ x: 0, y: 0, p: 1, t: 0 }])).toEqual([]);
        const packed = packOrient(pts);
        expect(packed).toEqual([90, 0.5, -1, 0]);
        const back = withOrient(
            pts.map(({ x, y, p, t }) => ({ x, y, p, t })),
            packed,
        );
        expect(back[0]).toMatchObject({ a: 90, l: 0.5 });
        expect(back[1]).not.toHaveProperty('a');
        expect(withOrient(back, [1, 2, 3])).toBe(back); // wrong length: ignored
    });

    it('tilt widens the dab and the pen angle turns it', () => {
        const dabs = (params: object, pt: object) => {
            const w = new DabWalker(resolveStamp({ spacing: 1, ...params }), 10, '#000000', 1);
            return w.push({ x: 0, y: 0, p: 1, t: 0, ...pt });
        };
        const flat = dabs({ tiltSize: 1 }, { l: 1 })[0];
        const upright = dabs({ tiltSize: 1 }, {})[0];
        expect(flat.size).toBeCloseTo(upright.size * 2);
        expect(dabs({ penAngle: true }, { a: 90 })[0].angle).toBeCloseTo(Math.PI / 2);
        expect(dabs({ penAngle: false }, { a: 90 })[0].angle).toBeCloseTo(0);
    });
});
