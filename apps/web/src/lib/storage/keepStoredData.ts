import { requestPersistence } from 'opendb-store';

let asked: Promise<boolean> | null = null;

/**
 * Asks the browser, once per session, to keep fateboard's storage (BUG-174). Without it IndexedDB is "best
 * effort": Chrome and Firefox may clear it when the disk runs low, Safari after 7 days without a visit. Chrome
 * answers silently (from site engagement); Firefox shows its "store data" prompt once and remembers the answer.
 * Resolves to whether the storage is persistent now; never rejects.
 */
export function keepStoredData(): Promise<boolean> {
    asked ??= (async () => {
        try {
            if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
            if (await navigator.storage.persisted?.()) return true;
            return await requestPersistence();
        } catch {
            return false;
        }
    })();
    return asked;
}

/** Whether this browser keeps fateboard's storage (Settings shows it). Never rejects. */
export async function isStoredDataKept(): Promise<boolean> {
    try {
        return (await navigator.storage?.persisted?.()) === true;
    } catch {
        return false;
    }
}
