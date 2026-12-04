/**
 * One editor tab saves at a time (BUG-163; owner 2026-12-03: "one tab at a time").
 *
 * Two tabs on `/draw` both autosaved the same project, so the one that saved last silently replaced
 * the other's board. Now the tab that saves holds the Web Lock `fateboard-editor`. A new tab asks for
 * it BEFORE it reads the saved board: if another tab holds it, a `claim` message on the
 * BroadcastChannel of the same name tells that tab to save its last change and stop saving; it then
 * lets go, and the new tab reads the newest board. A holder that does not answer (a frozen background
 * tab) loses the lock after `CLAIM_TIMEOUT_MS`, without saving. A tab that was taken over stays so
 * until it is reloaded ("Use here").
 *
 * Browsers without Web Locks or BroadcastChannel keep the old behaviour (every tab saves).
 */
export const EDITOR_LOCK = 'fateboard-editor';
export const CLAIM_TIMEOUT_MS = 3000;

/** What a tab that is taken over does: save its last change (when it still may), then stop saving. */
export type YieldHandler = (options: { save: boolean }) => Promise<void> | void;

export interface EditorTabsEnv {
    /** Lock and channel name (tests use their own). */
    name?: string;
    locks?: LockManager;
    channel?: () => BroadcastChannel;
    timeoutMs?: number;
}

type TabState = 'idle' | 'claiming' | 'active' | 'yielding' | 'yielded';

/** `env` is read on the first claim, so nothing touches browser APIs at import time. */
export function createEditorTabs(env: () => EditorTabsEnv) {
    let state: TabState = 'idle';
    let claiming: Promise<void> | null = null;
    let release: (() => void) | null = null;
    let channel: BroadcastChannel | null = null;
    let onYield: YieldHandler | null = null;
    const listeners = new Set<() => void>();

    const yieldTo = async (save: boolean) => {
        if (state !== 'active') return;
        state = 'yielding';
        try {
            await onYield?.({ save });
        } catch (error) {
            console.error('[storage] this tab could not finish saving before handing over:', error);
        }
        state = 'yielded';
        release?.();
        release = null;
        channel?.close();
        channel = null;
        listeners.forEach((listener) => listener());
    };

    /** Asks for the lock and keeps it until `release`; false when busy (`ifAvailable`). */
    const acquire = (locks: LockManager, name: string, options: LockOptions) =>
        new Promise<boolean>((resolve, reject) => {
            locks
                .request(name, options, (lock) => {
                    if (!lock) {
                        resolve(false);
                        return undefined;
                    }
                    state = 'active';
                    resolve(true);
                    return new Promise<void>((done) => {
                        release = done;
                    });
                })
                .catch((error: unknown) => {
                    // held and then stolen by a tab that waited too long for an answer
                    if (state === 'active') void yieldTo(false);
                    else reject(error); // the wait timed out before it was granted
                });
        });

    return {
        /**
         * Become the tab that saves (call before reading the saved board). Resolves once this tab
         * holds the lock, or at once when it already does, was taken over, or the browser cannot do it.
         */
        claim(handler: YieldHandler): Promise<void> {
            onYield = handler;
            if (state !== 'idle') return claiming ?? Promise.resolve();
            const {
                name = EDITOR_LOCK,
                locks,
                channel: open,
                timeoutMs = CLAIM_TIMEOUT_MS,
            } = env();
            if (!locks || !open) return Promise.resolve();
            state = 'claiming';
            claiming = (async () => {
                try {
                    channel = open();
                    channel.onmessage = (event: MessageEvent) => {
                        if ((event.data as { type?: string } | null)?.type === 'claim') {
                            void yieldTo(true);
                        }
                    };
                    if (await acquire(locks, name, { ifAvailable: true })) return;
                    channel.postMessage({ type: 'claim' });
                    try {
                        await acquire(locks, name, { signal: AbortSignal.timeout(timeoutMs) });
                    } catch {
                        await acquire(locks, name, { steal: true });
                    }
                } catch (error) {
                    // never block the editor: save as before (every tab)
                    console.error('[storage] could not become the tab that saves:', error);
                    state = 'active';
                }
            })();
            return claiming;
        },

        /** Another tab took over: this one no longer saves (until reloaded). */
        isTakenOver: (): boolean => state === 'yielded',

        subscribe(listener: () => void): () => void {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

export type EditorTabs = ReturnType<typeof createEditorTabs>;
