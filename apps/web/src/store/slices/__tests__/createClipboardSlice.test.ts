import { Rect } from 'fabric';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clipStorage } from '@/lib/storage';
import { createHarness } from '@/test/sliceHarness';
import { createClipboardSlice } from '../createClipboardSlice';
import { placeClipInStudio } from '../clipboard/placeClip';

beforeEach(async () => {
    await clipStorage.update(() => []); // the in-memory project database outlives a test
});

const setup = (extra: object = {}) => {
    const showToast = vi.fn();
    const h = createHarness([createClipboardSlice as never], { showToast, ...extra });
    return { h, showToast };
};
const input = (key: string, kind = 'prop') =>
    ({ kind, name: key, key, data: { propId: key } }) as never;

describe('Library clipboard slice (docs/LIBRARY.md L2–L4)', () => {
    it('pushes, de-duplicates, pins and renames, kept in storage', async () => {
        const { h } = setup();
        await h.get().pushClip(input('tree'));
        await h.get().pushClip(input('bench'));
        await h.get().pushClip(input('tree'));
        expect(h.get().clipItems.map((c: { key: string }) => c.key)).toEqual(['tree', 'bench']);
        const id = h.get().clipItems[1].id;
        await h.get().pinClip(id, true);
        await h.get().renameClip(id, '  Park bench  ');
        expect(h.get().clipItems.find((c: { id: string }) => c.id === id)).toMatchObject({
            pinned: true,
            name: 'Park bench',
        });
        await h.get().loadClips();
        expect(h.get().clipItems).toHaveLength(2);
    });

    it('Remove offers Undo', async () => {
        const { h, showToast } = setup();
        await h.get().pushClip(input('a'));
        const id = h.get().clipItems[0].id;
        expect(await h.get().removeClip(id)).toBe(true);
        expect(h.get().clipItems).toEqual([]);
        showToast.mock.calls.at(-1)![0].onAction();
        await vi.waitFor(() => expect(h.get().clipItems).toHaveLength(1));
    });

    it('a Ctrl+C on the board lands in the clipboard by itself', async () => {
        const { h } = setup();
        h.set({ clipboard: new Rect({ width: 10, height: 10, fill: 'red' }) });
        await vi.waitFor(() =>
            expect(h.get().clipItems.some((c: { kind: string }) => c.kind === 'objects')).toBe(
                true,
            ),
        );
    });

    it('a prop clip goes on the page through the props slice', async () => {
        const addProp = vi.fn(() => Promise.resolve(true));
        const canvas = { getVpCenter: () => ({ x: 0, y: 0 }), on: () => () => {} };
        const { h } = setup({ canvas, addProp });
        await h.get().pushClip(input('tree'));
        expect(await h.get().applyClip(h.get().clipItems[0].id, { x: 5, y: 6 })).toBe(true);
        expect(addProp).toHaveBeenCalledWith('tree', { at: { x: 5, y: 6 } });
    });
});

describe('clips in the studio (L4)', () => {
    it('characters join the cast, props stand on the stage, objects are refused', async () => {
        const addSceneActor = vi.fn();
        const addSceneProp = vi.fn(() => Promise.resolve(true));
        const p = { canvas: null, studioMode: 'scene' as const, addSceneActor, addSceneProp };
        const clip = (kind: string, data: unknown) =>
            ({
                v: 1,
                id: 'x',
                kind,
                name: 'x',
                createdAt: 0,
                pinned: false,
                key: 'x',
                data,
            }) as never;
        expect(await placeClipInStudio(p, clip('prop', { propId: 'tree' }))).toBe(true);
        expect(addSceneProp).toHaveBeenCalledWith('tree');
        expect(await placeClipInStudio(p, clip('objects', { json: {} }))).toBe(false);
        expect(await placeClipInStudio(p, clip('character', null))).toBe(false);
        expect(addSceneActor).not.toHaveBeenCalled();
    });
});
