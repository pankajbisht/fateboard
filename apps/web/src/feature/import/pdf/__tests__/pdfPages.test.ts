// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_SIDE } from '../../downscaleImage';
import { pdfDone, pdfPageSize } from '../pdfPages';

describe('pdfPageSize', () => {
    it('A4 is 794 × 1123 px, drawn at twice that', () => {
        const a4 = pdfPageSize(595.28, 841.89);
        expect(a4).toMatchObject({ width: 794, height: 1123 });
        expect(a4.scale).toBeCloseTo(2.667, 2);
    });

    it('a poster stays inside the page limit and the picture limit', () => {
        const poster = pdfPageSize(20000, 10000);
        expect(poster.width).toBe(10000);
        expect(poster.height).toBe(5000);
        expect(poster.scale * 20000).toBeLessThanOrEqual(MAX_IMAGE_SIDE + 1);
    });
});

describe('pdfDone', () => {
    it('says when pages were left out', () => {
        expect(pdfDone('a.pdf', 1, 1)).toBe('Opened a.pdf (1 page).');
        expect(pdfDone('a.pdf', 50, 80)).toBe('Opened the first 50 pages of a.pdf: it has 80.');
    });
});
