// @vitest-environment node
/**
 * BUG-163: two editor tabs both autosaved the same project, so the last one to save silently replaced
 * the other's board. Now one tab at a time saves: a new tab takes over after the old one has saved its
 * last change and stopped. Runs on Node's real Web Locks and BroadcastChannel; each test has its own
 * lock name, so tests never wait for each other.
 */
import { describe, expect, it, vi } from 'vitest';
import { createEditorTabs, type EditorTabsEnv } from '@/lib/storage';

let n = 0;
const tabsOn = (name: string, extra: Partial<EditorTabsEnv> = {}) =>
    createEditorTabs(() => ({
        name,
        locks: navigator.locks,
        channel: () => new BroadcastChannel(name),
        ...extra,
    }));
const pair = () => {
    const name = `editor-tabs-test-${++n}`;
    return { a: tabsOn(name), b: tabsOn(name), name };
};

describe('one editor tab saves at a time (BUG-163)', () => {
    it('the only tab claims at once and is never taken over', async () => {
        const { a } = pair();
        const stop = vi.fn();
        await a.claim(stop);
        expect(stop).not.toHaveBeenCalled();
        expect(a.isTakenOver()).toBe(false);
    });

    it('a new tab reads the board only after the old tab saved its last change and stopped', async () => {
        const { a, b } = pair();
        const events: string[] = [];
        await a.claim(async ({ save }) => {
            events.push(`a stops (save: ${save})`);
            await new Promise((r) => setTimeout(r, 30)); // the last IndexedDB write
            events.push('a saved');
        });
        const seen = vi.fn();
        a.subscribe(seen);

        await b.claim(() => undefined);
        events.push('b reads the board');

        expect(events).toEqual(['a stops (save: true)', 'a saved', 'b reads the board']);
        expect(a.isTakenOver()).toBe(true);
        expect(seen).toHaveBeenCalled();
        expect(b.isTakenOver()).toBe(false);
    });

    it('the old tab can take over again later (Use here)', async () => {
        const { a, b, name } = pair();
        await a.claim(() => undefined);
        const bStops = vi.fn();
        await b.claim(bStops);
        await tabsOn(name).claim(() => undefined); // tab A after its reload
        expect(bStops).toHaveBeenCalledWith({ save: true });
        expect(b.isTakenOver()).toBe(true);
    });

    it('a tab that does not answer (frozen) loses the lock after the wait, without saving', async () => {
        const name = `editor-tabs-test-${++n}`;
        // A hears nothing: its channel has another name
        const a = tabsOn(name, { channel: () => new BroadcastChannel(`${name}-deaf`) });
        const b = tabsOn(name, { timeoutMs: 50 });
        const aStops = vi.fn();
        await a.claim(aStops);

        await b.claim(() => undefined);
        await vi.waitFor(() => expect(a.isTakenOver()).toBe(true));
        expect(aStops).toHaveBeenCalledWith({ save: false });
    });

    it('claiming twice (a mode switch) is one claim', async () => {
        const { a, b } = pair();
        const aStops = vi.fn();
        await a.claim(aStops);
        await a.claim(aStops);
        await b.claim(() => undefined);
        expect(aStops).toHaveBeenCalledTimes(1);
    });

    it('a browser without Web Locks keeps every tab saving, as before', async () => {
        const tabs = createEditorTabs(() => ({}));
        await expect(tabs.claim(() => undefined)).resolves.toBeUndefined();
        expect(tabs.isTakenOver()).toBe(false);
    });
});
