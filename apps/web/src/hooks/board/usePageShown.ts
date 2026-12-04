import { useEffect } from 'react';
import { useStore } from '@store';

/** Reading the saved board hangs (blocked IndexedDB, a huge project): the page shows anyway after this. */
export const SHOW_PAGE_AFTER_MS = 3000;

/**
 * DESIGN board: may the page be seen yet? After a refresh the store starts at the default page size and the
 * saved one arrives later (async storage), so the page stays invisible until it has its own size (BUG-291).
 * It still takes input: a drawing made meanwhile is kept (BUG-187). Once true it stays true, so a remount
 * (mode switch, back from Settings) shows the page at once.
 */
export function usePageShown(): boolean {
    const opened = useStore((s) => s.pageOpened);
    useEffect(() => {
        if (opened) return;
        const timer = setTimeout(() => useStore.getState().markPageOpened(), SHOW_PAGE_AFTER_MS);
        return () => clearTimeout(timer);
    }, [opened]);
    return opened;
}
