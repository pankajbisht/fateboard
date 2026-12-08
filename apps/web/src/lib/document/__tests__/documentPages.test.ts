// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { documentPages } from '../pageSetup';

describe('all-pages exports (BUG-237)', () => {
    it('leave master pages out, by the live role for the open page', () => {
        const pages = [
            { id: 'm', canvasJSON: { pageRole: 'master' } },
            { id: 'a', canvasJSON: null },
            { id: 'b', canvasJSON: {} },
        ];
        expect(documentPages(pages, 'b', 'master').map((p) => p.id)).toEqual(['a']);
        expect(documentPages(pages, 'm', 'page').map((p) => p.id)).toEqual(['m', 'a', 'b']);
    });
});
