// @vitest-environment node
/** BUG-108: the design board draws at the screen's density, within the browser's canvas limit. */
import { describe, expect, it } from 'vitest';
import {
    MAX_BACKSTORE_AREA,
    MAX_BACKSTORE_PX,
    boardDensity,
    isAppleTouch,
    exportScale,
} from './renderRatio';

const IPHONE = {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15',
    platform: 'iPhone',
    maxTouchPoints: 5,
};
// iPadOS Safari asks for desktop sites: it says Mac, but a Mac has no touch screen
const IPAD = {
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    platform: 'MacIntel',
    maxTouchPoints: 5,
};
const MAC = { ...IPAD, maxTouchPoints: 0 };
const WINDOWS_TOUCH = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0)',
    platform: 'Win32',
    maxTouchPoints: 10,
};

describe('boardDensity', () => {
    it('= devicePixelRatio, never below 1', () => {
        expect(boardDensity(2, 1500)).toBe(2);
        expect(boardDensity(0.8, 1500)).toBe(1);
        expect(boardDensity(NaN, 1500)).toBe(1);
    });

    it('never makes a buffer side larger than the browser limit', () => {
        expect(6000 * boardDensity(3, 6000)).toBeLessThanOrEqual(MAX_BACKSTORE_PX);
    });

    it('keeps a buffer within the area limit when one is given (BUG-238)', () => {
        // an iPad showing Safari on a 1440p external display: 2752 × 1632 CSS px window at 2x = 18 M px
        const d = boardDensity(2, 2752, 1632, MAX_BACKSTORE_AREA);
        expect(d).toBeLessThan(2);
        expect(2752 * d * 1632 * d).toBeLessThanOrEqual(MAX_BACKSTORE_AREA);
        // its own screen is far below the limit: full density
        expect(boardDensity(2, 1376 + 192, 1032 + 192, MAX_BACKSTORE_AREA)).toBe(2);
        // no limit: unchanged
        expect(boardDensity(2, 2752, 1632, Infinity)).toBe(2);
    });
});

describe('isAppleTouch (BUG-238: only there is a canvas limited by area)', () => {
    it('an iPhone and an iPad (also when it says Mac); not a Mac or a Windows tablet', () => {
        expect(isAppleTouch(IPHONE)).toBe(true);
        expect(isAppleTouch(IPAD)).toBe(true);
        expect(isAppleTouch(MAC)).toBe(false);
        expect(isAppleTouch(WINDOWS_TOUCH)).toBe(false);
        expect(isAppleTouch(undefined)).toBe(false);
    });
});

describe('export scale (BUG-316)', () => {
    it('lowers the scale to fit the area limit, and only then', () => {
        expect(exportScale(2, 1000, 1000, Infinity)).toBe(2);
        expect(exportScale(2, 1000, 1000, MAX_BACKSTORE_AREA)).toBe(2);
        const k = exportScale(4, 4096, 2048, MAX_BACKSTORE_AREA);
        expect(4096 * k * 2048 * k).toBeCloseTo(MAX_BACKSTORE_AREA);
    });
});
