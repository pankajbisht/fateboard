import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('opendb-store', async (orig) => ({
    ...(await orig<typeof import('opendb-store')>()),
    requestPersistence: vi.fn(() => Promise.resolve(true)),
}));

afterEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
});

const stubStorage = (persisted: boolean) =>
    vi.stubGlobal('navigator', {
        ...navigator,
        storage: { persisted: vi.fn(() => Promise.resolve(persisted)), persist: vi.fn() },
    });

describe('keep stored data (BUG-174)', () => {
    it('asks once per session, and not when already kept', async () => {
        stubStorage(false);
        const { keepStoredData } = await import('../keepStoredData');
        const opendb = await import('opendb-store');
        expect(await keepStoredData()).toBe(true);
        expect(await keepStoredData()).toBe(true);
        expect(opendb.requestPersistence).toHaveBeenCalledTimes(1);
    });

    it('does not ask when the browser already keeps it', async () => {
        stubStorage(true);
        const { keepStoredData, isStoredDataKept } = await import('../keepStoredData');
        const opendb = await import('opendb-store');
        vi.mocked(opendb.requestPersistence).mockClear();
        expect(await keepStoredData()).toBe(true);
        expect(opendb.requestPersistence).not.toHaveBeenCalled();
        expect(await isStoredDataKept()).toBe(true);
    });

    it('is false, never throwing, without the storage API', async () => {
        vi.stubGlobal('navigator', { ...navigator, storage: undefined });
        const { keepStoredData, isStoredDataKept } = await import('../keepStoredData');
        expect(await keepStoredData()).toBe(false);
        expect(await isStoredDataKept()).toBe(false);
    });
});
