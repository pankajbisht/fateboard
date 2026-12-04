// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { verticalLayout } from '../verticalText';

describe('vertical text (manga kit v2)', () => {
    it('reads top to bottom, the first line on the right', () => {
        expect(verticalLayout('あいう\nえお')).toBe('えあ\nおい\n　う');
    });

    it('turns punctuation to its vertical form', () => {
        expect(verticalLayout('「はい。」')).toBe('﹁\nは\nい\n︒\n﹂');
    });

    it('keeps surrogate pairs whole and handles empty text', () => {
        expect(verticalLayout('😀a')).toBe('😀\na');
        expect(verticalLayout('')).toBe('');
    });
});
