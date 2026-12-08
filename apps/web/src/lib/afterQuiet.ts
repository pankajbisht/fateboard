/**
 * Runs `task` once, after `ms` and then in an idle moment, so a heavy repaint does not land in the middle of
 * the next stroke (BUG-150). Returns how to call it off. Browsers without `requestIdleCallback` (Safari)
 * run it after `ms`.
 */
export function afterQuiet(task: () => void, ms: number): () => void {
    let idle: number | undefined;
    const timer = setTimeout(() => {
        if (typeof requestIdleCallback !== 'function') return task();
        idle = requestIdleCallback(() => task(), { timeout: 2000 });
    }, ms);
    return () => {
        clearTimeout(timer);
        if (idle !== undefined) cancelIdleCallback(idle);
    };
}
