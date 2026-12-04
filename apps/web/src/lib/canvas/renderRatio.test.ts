// @vitest-environment node
/** BUG-108: the design board draws at the screen's density, within the browser's canvas limit. */
import { describe, expect, it } from 'vitest';
import { MAX_BACKSTORE_PX, boardDensity } from './renderRatio';

describe('boardDensity', () => {
    it('= devicePixelRatio, never below 1', () => {
        expect(boardDensity(2, 1500)).toBe(2);
        expect(boardDensity(0.8, 1500)).toBe(1);
        expect(boardDensity(NaN, 1500)).toBe(1);
    });

    it('never makes a buffer side larger than the browser limit', () => {
        expect(6000 * boardDensity(3, 6000)).toBeLessThanOrEqual(MAX_BACKSTORE_PX);
    });
});
