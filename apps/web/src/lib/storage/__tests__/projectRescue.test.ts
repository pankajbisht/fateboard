// @vitest-environment node
/**
 * BUG-292: a reload less than a second after a change could lose it, because the IndexedDB write
 * started while the page unloads may never commit. The unload writes a synchronous rescue copy
 * (localStorage); the next load prefers it only when it is newer than the saved project.
 */
import { describe, expect, it } from 'vitest';
import {
    RESCUE_KEY,
    RESCUE_MAX_CHARS,
    createMemoryBackend,
    createProjectStorage,
    type KeyValueBackend,
    type ProjectDoc,
    type SyncKeyValue,
} from '@/lib/storage';

const doc = (savedAt: string, id = 'p1'): ProjectDoc => ({
    app: 'fateboard',
    version: 1,
    currentPageId: id,
    pages: [{ id }],
    savedAt,
});

const memoryPrefs = (): SyncKeyValue & { data: Map<string, unknown> } => {
    const data = new Map<string, unknown>();
    return {
        data,
        get: (key) => data.get(key),
        set: (key, value) => (data.set(key, value), true),
        remove: (key) => data.delete(key),
    };
};

const setup = () => {
    const backend: KeyValueBackend = createMemoryBackend();
    const prefs = memoryPrefs();
    const make = () => createProjectStorage(() => ({ backend, legacy: null, prefs }));
    return { backend, prefs, make };
};

const T1 = '2026-12-03T10:00:00.000Z';
const T2 = '2026-12-03T10:00:00.400Z';

describe('rescue copy written on unload (BUG-292)', () => {
    it('a rescue newer than the saved project is what loads next time', async () => {
        const { make } = setup();
        const before = make();
        await before.save(doc(T1, 'old'));
        expect(before.rescue(doc(T2, 'new'))).toBe(true); // the IndexedDB write never committed

        const loaded = await make().load(); // the reloaded page
        expect(loaded).toEqual({ kind: 'project', project: doc(T2, 'new') });
    });

    it('a rescue that is not newer is ignored (the IndexedDB write did commit)', async () => {
        const { make } = setup();
        const before = make();
        before.rescue(doc(T1, 'old'));
        await before.save(doc(T2, 'new'));

        expect(await make().load()).toEqual({ kind: 'project', project: doc(T2, 'new') });
    });

    it('a rescue with no saved project at all still loads (first change, then reload)', async () => {
        const { make } = setup();
        make().rescue(doc(T1));
        expect(await make().load()).toEqual({ kind: 'project', project: doc(T1) });
    });

    it('is removed once a save at least as new succeeds, not by an older save finishing late', async () => {
        const { make, prefs } = setup();
        const s = make();
        s.rescue(doc(T2));
        await s.save(doc(T1)); // a write that started before the unload, finishing after it
        expect(prefs.data.has(RESCUE_KEY)).toBe(true);
        await s.save(doc(T2));
        expect(prefs.data.has(RESCUE_KEY)).toBe(false);
    });

    it('a rescue adopted on load is removed by the next save', async () => {
        const { make, prefs } = setup();
        make().rescue(doc(T1));
        const next = make();
        await next.load();
        await next.save(doc('2026-12-03T10:00:05.000Z'));
        expect(prefs.data.has(RESCUE_KEY)).toBe(false);
    });

    it('"New board" (clear) removes it, so the old board does not come back', async () => {
        const { make } = setup();
        const s = make();
        s.rescue(doc(T1));
        await s.clear();
        expect(await make().load()).toBeNull();
    });

    it('a board too large for localStorage is not copied (it would block settings)', () => {
        const { make, prefs } = setup();
        const big = { ...doc(T1), pages: [{ id: 'p', data: 'x'.repeat(RESCUE_MAX_CHARS) }] };
        expect(make().rescue(big)).toBe(false);
        expect(prefs.data.has(RESCUE_KEY)).toBe(false);
    });

    it('a damaged or undated rescue is ignored', async () => {
        const { make, prefs } = setup();
        await make().save(doc(T1));
        prefs.data.set(RESCUE_KEY, '{not json');
        expect(await make().load()).toEqual({ kind: 'project', project: doc(T1) });
        prefs.data.set(RESCUE_KEY, JSON.stringify({ ...doc(T2), savedAt: undefined }));
        expect(await make().load()).toEqual({ kind: 'project', project: doc(T1) });
    });
});
