// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
    MAX_CLIPS,
    MAX_UNPINNED,
    addClip,
    filterClips,
    parseClip,
    trimClips,
    type ClipItem,
} from '../clip';

const item = (i: number, extra: Partial<ClipItem> = {}): ClipItem => ({
    v: 1,
    id: `c${i}`,
    kind: 'objects',
    name: `Item ${i}`,
    createdAt: i,
    pinned: false,
    key: `k${i}`,
    data: { json: {}, width: 1, height: 1 },
    ...extra,
});

describe('library clip items (docs/LIBRARY.md L2)', () => {
    it('parses stored items and drops what it cannot use', () => {
        expect(parseClip(item(1))).toEqual(item(1));
        expect(parseClip({ ...item(1), v: 2 })).toBeNull();
        expect(parseClip({ ...item(1), kind: 'virus' })).toBeNull();
        expect(parseClip({ ...item(1), data: undefined })).toBeNull();
        expect(parseClip({ ...item(1), thumb: 'x'.repeat(70_000) })).not.toHaveProperty('thumb');
    });

    it('the same thing pushed again moves to the top and keeps its id and pin', () => {
        const list = [item(1, { pinned: true }), item(2)];
        const next = addClip(list, { kind: 'objects', name: 'Again', key: 'k1', data: {} }, 99);
        expect(next[0]).toMatchObject({ id: 'c1', pinned: true, name: 'Again', createdAt: 99 });
        expect(next).toHaveLength(2);
        const added = addClip(
            next,
            { kind: 'prop', name: '', key: 'new', data: { propId: 'tree' } },
            100,
        );
        expect(added[0]).toMatchObject({ key: 'new', name: 'Untitled', pinned: false });
    });

    it('keeps the newest unpinned items and every pinned one, within the cap', () => {
        const many = Array.from({ length: 50 }, (_, i) => item(i, { pinned: i < 5 }));
        const kept = trimClips(many);
        expect(kept.filter((c) => !c.pinned)).toHaveLength(MAX_UNPINNED);
        expect(kept.filter((c) => c.pinned)).toHaveLength(5);
        expect(kept[0].createdAt).toBe(49);
        const huge = Array.from({ length: 300 }, (_, i) => item(i, { pinned: true }));
        expect(trimClips(huge)).toHaveLength(MAX_CLIPS);
    });

    it('filters by name and kind, pinned first', () => {
        const list = [
            item(1, { name: 'Tree' }),
            item(2, { name: 'Sakura tree', pinned: true, kind: 'prop' }),
            item(3),
        ];
        expect(filterClips(list, 'tree', 'all').map((c) => c.id)).toEqual(['c2', 'c1']);
        expect(filterClips(list, '', 'prop').map((c) => c.id)).toEqual(['c2']);
    });
});
