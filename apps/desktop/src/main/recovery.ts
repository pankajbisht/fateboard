/**
 * Crash recovery rules (pure). When the editor page crashes, the window reloads it so autosave can offer a
 * restore, but only a few times in a short window: a page that keeps crashing must not loop forever.
 */
export const MAX_RELOADS = 3;
export const RELOAD_WINDOW_MS = 60_000;

/** Exit reasons that are not crashes (normal shutdown). */
const CLEAN_REASONS = new Set(['clean-exit']);

export function isCrash(reason: string): boolean {
    return !CLEAN_REASONS.has(reason);
}

/**
 * @param recent timestamps (ms) of earlier automatic reloads of this window
 * @returns whether to reload now, and the history to keep
 */
export function planReload(
    recent: readonly number[],
    now: number,
): { reload: boolean; recent: number[] } {
    const kept = recent.filter((time) => now - time < RELOAD_WINDOW_MS);
    if (kept.length >= MAX_RELOADS) return { reload: false, recent: kept };
    return { reload: true, recent: [...kept, now] };
}
