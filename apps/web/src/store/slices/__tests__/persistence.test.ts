// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { editorTabs, projectStorage, type ProjectDoc, type YieldHandler } from '@/lib/storage';
import { PERSIST_DELAY_MS, PERSIST_MAX_WAIT_MS, createPersistence } from '../canvas/persistence';

// P2 (docs/PERFORMANCE_AUDIT.md): 1 s of quiet before a save, never more than 5 s after the first change.
describe('autosave timing (P2)', () => {
    let save: ReturnType<typeof vi.spyOn>;
    const doc = { pages: [] } as unknown as ProjectDoc;
    const peers = { canvas: {}, captureProject: () => doc, saveBoard: () => undefined };

    beforeEach(() => {
        vi.useFakeTimers();
        save = vi.spyOn(projectStorage, 'save').mockResolvedValue(undefined);
    });
    afterEach(() => {
        vi.useRealTimers();
        save.mockRestore();
    });

    it('a burst of edits is one save, after the quiet time', async () => {
        const p = createPersistence(() => peers);
        for (let i = 0; i < 5; i++) {
            p.schedule();
            await vi.advanceTimersByTimeAsync(100);
        }
        expect(save).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(PERSIST_DELAY_MS);
        expect(save).toHaveBeenCalledTimes(1);
    });

    it('edits that never pause are still saved within the max wait', async () => {
        const p = createPersistence(() => peers);
        let savedAt = -1;
        save.mockImplementation(async () => {
            if (savedAt < 0) savedAt = Date.now();
        });
        const t0 = Date.now();
        for (let i = 0; i < 30; i++) {
            p.schedule();
            await vi.advanceTimersByTimeAsync(250); // shorter than any quiet time
        }
        expect(savedAt).toBeGreaterThan(0);
        expect(savedAt - t0).toBeLessThanOrEqual(PERSIST_MAX_WAIT_MS);
    });

    it('nothing is saved while locked, and the request is remembered', async () => {
        const p = createPersistence(() => peers);
        p.state.lock++;
        p.schedule();
        await vi.advanceTimersByTimeAsync(PERSIST_MAX_WAIT_MS);
        expect(save).not.toHaveBeenCalled();
        expect(p.state.dropped).toBe(true);
    });

    it('flush saves a pending change at once', async () => {
        const p = createPersistence(() => peers);
        p.schedule();
        const whole = vi.spyOn(projectStorage, 'saveWhole').mockResolvedValue(undefined);
        p.flush();
        expect(whole).toHaveBeenCalledTimes(1); // one write: it must not be cut off
        expect(save).not.toHaveBeenCalled();
        whole.mockRestore();
    });
});

// BUG-292: the IndexedDB write started while the page unloads may never commit, so the unload also
// writes a synchronous rescue copy of the same capture.
describe('saving when the page unloads (BUG-292)', () => {
    let save: ReturnType<typeof vi.spyOn>;
    let rescue: ReturnType<typeof vi.spyOn>;
    const doc = { pages: [], savedAt: '2026-12-03T10:00:00.000Z' } as unknown as ProjectDoc;
    const capture = vi.fn(() => doc);
    const peers = { canvas: {}, captureProject: capture, saveBoard: () => undefined };

    beforeEach(() => {
        vi.useFakeTimers();
        capture.mockClear();
        save = vi.spyOn(projectStorage, 'save').mockResolvedValue(undefined);
        rescue = vi.spyOn(projectStorage, 'rescue').mockReturnValue(true);
    });
    afterEach(() => {
        vi.useRealTimers();
        save.mockRestore();
        rescue.mockRestore();
    });

    it('a change made just before the unload is copied and written, from one capture', () => {
        const p = createPersistence(() => peers);
        p.schedule();
        const whole = vi.spyOn(projectStorage, 'saveWhole').mockResolvedValue(undefined);
        p.saveOnUnload();
        expect(capture).toHaveBeenCalledTimes(1);
        expect(rescue).toHaveBeenCalledWith(doc);
        expect(whole).toHaveBeenCalledWith(doc);
        whole.mockRestore();
    });

    it('a save still being written when the page unloads is copied too', async () => {
        save.mockReturnValue(new Promise<void>(() => undefined)); // never commits
        const p = createPersistence(() => peers);
        p.schedule();
        await vi.advanceTimersByTimeAsync(PERSIST_DELAY_MS); // the debounced write starts
        p.saveOnUnload();
        expect(rescue).toHaveBeenCalledTimes(1);
    });

    it('nothing unsaved: no copy (beforeunload and pagehide both fire on a reload)', async () => {
        const p = createPersistence(() => peers);
        p.schedule();
        await vi.advanceTimersByTimeAsync(PERSIST_DELAY_MS); // saved
        p.saveOnUnload();
        expect(rescue).not.toHaveBeenCalled();
    });

    it('the second unload event of the same reload does not copy again', () => {
        save.mockReturnValue(new Promise<void>(() => undefined));
        const p = createPersistence(() => peers);
        p.schedule();
        p.saveOnUnload(); // beforeunload
        p.saveOnUnload(); // pagehide
        expect(rescue).toHaveBeenCalledTimes(1);
    });

    it('never copies a half-loaded board (locked or switching pages)', () => {
        const p = createPersistence(() => peers);
        p.schedule();
        p.state.lock++;
        p.saveOnUnload();
        expect(rescue).not.toHaveBeenCalled();
    });
});

// BUG-163: when another tab takes over, this one saves its last change, then never saves again.
describe('handing over to another tab (BUG-163)', () => {
    let save: ReturnType<typeof vi.spyOn>;
    let handOver: YieldHandler | undefined;
    const doc = { pages: [] } as unknown as ProjectDoc;
    const peers = { canvas: {}, captureProject: () => doc, saveBoard: () => undefined };

    beforeEach(() => {
        vi.useFakeTimers();
        save = vi.spyOn(projectStorage, 'save').mockResolvedValue(undefined);
        vi.spyOn(editorTabs, 'claim').mockImplementation(async (handler) => {
            handOver = handler;
        });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        handOver = undefined;
    });

    it('saves the waiting change, then nothing more, not even on unload', async () => {
        const whole = vi.spyOn(projectStorage, 'saveWhole').mockResolvedValue(undefined);
        const p = createPersistence(() => peers);
        await p.claimTab();
        p.schedule();
        await handOver!({ save: true });
        expect(whole).toHaveBeenCalledTimes(1);

        p.schedule();
        await vi.advanceTimersByTimeAsync(PERSIST_MAX_WAIT_MS);
        p.saveOnUnload();
        p.flush();
        expect(whole).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
        whole.mockRestore();
    });

    it('the saved board is read only after this tab became the one that saves', async () => {
        const order: string[] = [];
        vi.spyOn(editorTabs, 'claim').mockImplementation(async () => {
            order.push('claimed');
        });
        vi.spyOn(projectStorage, 'load').mockImplementation(async () => {
            order.push('read');
            return null;
        });
        await createPersistence(() => peers).loadProject();
        expect(order).toEqual(['claimed', 'read']);
    });

    it('taken over without warning (frozen tab): stops without saving', async () => {
        const p = createPersistence(() => peers);
        await p.claimTab();
        p.schedule();
        await handOver!({ save: false });
        await vi.advanceTimersByTimeAsync(PERSIST_MAX_WAIT_MS);
        expect(save).not.toHaveBeenCalled();
    });
});
