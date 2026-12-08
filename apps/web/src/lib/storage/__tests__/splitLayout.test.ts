// @vitest-environment node
/** Autosave by parts (BUG-164, BUG-239): only changes are written, a photo once, old saves still open. */
import { describe, expect, it, vi } from 'vitest';
import { createMemoryBackend } from '../adapters/memory';
import { PROJECT_KEY, createProjectStorage, type ProjectDoc } from '../projectStorage';
import { SPLIT_KEY } from '../splitLayout';

const photo = `data:image/png;base64,${'A'.repeat(20_000)}`;
const page = (id: string, src = photo) => ({
    id,
    canvasJSON: {
        objects: [
            { type: 'image', src },
            { type: 'image', src },
        ],
    },
});
const doc = (savedAt: string, pages: unknown[]): ProjectDoc => ({
    app: 'fateboard',
    version: 1,
    currentPageId: 'a',
    savedAt,
    pages,
});
const T1 = '2026-12-08T10:00:00.000Z';
const T2 = '2026-12-08T11:00:00.000Z';

function setup() {
    const backend = createMemoryBackend();
    const set = vi.spyOn(backend, 'set');
    const written = () => set.mock.calls.map(([key]) => key);
    const make = () => createProjectStorage(() => ({ backend }));
    const parts = async () => ((await backend.get(SPLIT_KEY)) as { keys: string[] }).keys;
    return { backend, set, written, make, parts };
}

describe('autosave by parts', () => {
    it('stores a photo once however often it is used, and loads the board as it was', async () => {
        const { written, make, parts } = setup();
        const saved = doc(T1, [page('a'), page('b')]);
        await make().save(saved);
        expect(written().filter((k) => k.includes('.asset.'))).toHaveLength(1);
        expect(await parts()).toHaveLength(3);
        expect(await make().load()).toEqual({ kind: 'project', project: saved });
    });

    it('writes only the page that changed, and deletes what is no longer used', async () => {
        const { backend, set, written, make, parts } = setup();
        const storage = make();
        const keep = page('a');
        await storage.save(doc(T1, [keep, page('b')]));
        const before = await parts();
        set.mockClear();
        await storage.save(doc(T2, [keep, page('b', 'data:,tiny')]));
        expect(written().filter((k) => k.includes('.page.'))).toHaveLength(1);
        expect(written().filter((k) => k.includes('.asset.'))).toHaveLength(0);
        const after = await parts();
        for (const key of before.filter((k) => !after.includes(k)))
            expect(await backend.get(key)).toBeUndefined();
    });

    it('rewrites a part another tab removed', async () => {
        const { make } = setup();
        const mine = make();
        const first = page('a');
        await mine.save(doc(T1, [first]));
        await make().save(doc(T1, [page('z', 'data:,other')]));
        await mine.save(doc(T2, [first]));
        expect(await make().load()).toEqual({ kind: 'project', project: doc(T2, [first]) });
    });

    it('keeps the previous board when a save dies before the index', async () => {
        const { backend, make } = setup();
        const old = doc(T1, [page('a')]);
        await make().save(old);
        const real = backend.set.bind(backend);
        vi.spyOn(backend, 'set').mockImplementation((key, value) =>
            key === SPLIT_KEY || key === PROJECT_KEY
                ? Promise.reject(new Error('full'))
                : real(key, value),
        );
        await expect(make().save(doc(T2, [page('a', 'data:,new')]))).rejects.toThrow('full');
        expect(await make().load()).toEqual({ kind: 'project', project: old });
    });

    it('opens a board saved the old way, and the newer of the two layouts', async () => {
        const { backend, make } = setup();
        const old = doc(T1, [page('a')]);
        await backend.set(PROJECT_KEY, old);
        expect(await make().load()).toEqual({ kind: 'project', project: old });
        const next = doc(T2, [page('b')]);
        await make().save(next);
        expect(await make().load()).toEqual({ kind: 'project', project: next });
        // the old copy stays: a build from before this change still finds a board
        expect(await backend.get(PROJECT_KEY)).toEqual(old);
        const rolledBack = doc('2026-12-09T00:00:00.000Z', [page('c')]);
        await backend.set(PROJECT_KEY, rolledBack);
        expect(await make().load()).toEqual({ kind: 'project', project: rolledBack });
    });

    it('never opens half a board', async () => {
        const { backend, make, parts } = setup();
        await make().save(doc(T1, [page('a')]));
        await backend.delete((await parts())[0]);
        await expect(make().load()).rejects.toThrow('missing part');
    });

    it('clear removes both layouts and every part', async () => {
        const { backend, make, parts } = setup();
        await backend.set(PROJECT_KEY, doc(T1, []));
        await make().save(doc(T2, [page('a')]));
        const keys = await parts();
        await make().clear();
        for (const key of [PROJECT_KEY, SPLIT_KEY, ...keys])
            expect(await backend.get(key)).toBeUndefined();
        expect(await make().load()).toBeNull();
    });
});
