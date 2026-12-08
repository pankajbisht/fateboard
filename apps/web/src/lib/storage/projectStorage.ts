import type { KeyValueBackend, LegacySource, SyncKeyValue } from './types';
import { createSplitLayout } from './splitLayout';

/**
 * Autosave storage for the whole project (BUG-004, decision Q5).
 *
 * One versioned project document (`{ app, version, currentPageId, pages }`, the same shape as a
 * saved `.fateboard` file) lives in a `KeyValueBackend` (IndexedDB in the app, see `./index.ts`),
 * split into parts (`./splitLayout`). IndexedDB has no ~5 MB quota like localStorage, so photos fit.
 * Boards saved whole under `PROJECT_KEY` still load; that copy is left for an older build.
 *
 * Older saves are adopted on load, newest layout first:
 * 1. the pre-opendb IndexedDB database (`legacy`): every entry is copied once, a marker is written,
 *    then the old database is deleted;
 * 2. boards saved before projects existed sit in localStorage under `drawJson` (one canvas): they
 *    are returned as `{ kind: 'legacy' }`, the caller adopts them as Page 1, and the old key is
 *    removed after the first successful project save.
 *
 * Every method is async and may reject; callers catch and log (store actions never throw to React).
 */

export const PROJECT_KEY = 'project';
export const LEGACY_DRAW_KEY = 'drawJson';
/** One slot: the last saved board that could not be opened (BUG-154). */
export const UNREADABLE_KEY = 'project.unreadable';
/** Set once the pre-opendb IndexedDB database was copied; it is never read again after that. */
export const LEGACY_ADOPTED_KEY = 'legacy-indexeddb-adopted';
/**
 * The project as it was when the page unloaded (BUG-292), in the synchronous `prefs` store: an
 * IndexedDB write started while the page goes may never commit, a localStorage write always does.
 */
export const RESCUE_KEY = 'project.rescue';
/**
 * Larger boards (photos) get no rescue copy: localStorage holds about 5 MB per site, shared with the
 * settings, and a full one would stop settings from saving. They still get the IndexedDB write.
 */
export const RESCUE_MAX_CHARS = 1_500_000;

export type ProjectDoc = {
    app: 'fateboard';
    version: number;
    currentPageId: string | null;
    pages: unknown[];
    /** Shared styles of the project (lib/sharedStyles); absent in older files. */
    styles?: unknown[];
    savedAt?: string;
    exportedAt?: string;
};

export type StoredBoard =
    | { kind: 'project'; project: ProjectDoc }
    | { kind: 'legacy'; canvasJSON: Record<string, unknown> };

export type ProjectStorageDeps = {
    backend: KeyValueBackend;
    /** The pre-opendb IndexedDB layout, adopted once. */
    legacy?: LegacySource | null;
    /** Where `drawJson` (pre-project boards) lives. */
    prefs?: SyncKeyValue;
};

const isProjectDoc = (raw: unknown): raw is ProjectDoc =>
    !!raw && typeof raw === 'object' && Array.isArray((raw as ProjectDoc).pages);

/** `deps` is called once, on first use, so nothing touches storage at import time. */
export function createProjectStorage(deps: () => ProjectStorageDeps) {
    let resolved: ProjectStorageDeps | null = null;
    const current = (): ProjectStorageDeps => (resolved ??= deps());
    const split = createSplitLayout();

    /** The newer of the two layouts (the whole copy is newer after a rollback to an older build). */
    const readSaved = async (): Promise<unknown> => {
        const { backend } = current();
        const parts = await split.read(backend);
        const whole = await backend.get(PROJECT_KEY);
        if (!parts) return whole;
        const wholeAt = isProjectDoc(whole) ? (whole.savedAt ?? '') : '';
        return wholeAt > (parts.savedAt ?? '') ? whole : parts;
    };

    const readLegacyDraw = (): Record<string, unknown> | null => {
        try {
            const raw = current().prefs?.get(LEGACY_DRAW_KEY);
            if (raw === null || raw === undefined || raw === '') return null;
            const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
            return parsed && typeof parsed === 'object'
                ? (parsed as Record<string, unknown>)
                : null;
        } catch {
            return null;
        }
    };

    const removeLegacyDraw = () => {
        current().prefs?.remove(LEGACY_DRAW_KEY);
    };

    /** `savedAt` of a rescue copy that is still stored: removed once a save at least as new works. */
    let rescueAt: string | null = null;

    /** The rescue copy, when it is a dated project (else nothing: it cannot be ordered). */
    const readRescue = (): ProjectDoc | null => {
        try {
            const raw = current().prefs?.get(RESCUE_KEY);
            if (typeof raw !== 'string') return null;
            const parsed: unknown = JSON.parse(raw);
            return isProjectDoc(parsed) && typeof parsed.savedAt === 'string' ? parsed : null;
        } catch {
            return null;
        }
    };

    const removeRescue = () => {
        current().prefs?.remove(RESCUE_KEY);
        rescueAt = null;
    };

    /** Copies the old database once; returns its project (if any). Rejects if copying fails. */
    const adoptLegacyStore = async (): Promise<unknown> => {
        const { backend, legacy } = current();
        if (!legacy || (await backend.get(LEGACY_ADOPTED_KEY)) === true) return undefined;

        const old = await legacy.read();
        for (const [key, value] of Object.entries(old ?? {})) {
            await backend.set(key, value);
        }
        await backend.set(LEGACY_ADOPTED_KEY, true);
        try {
            await legacy.discard();
        } catch (error) {
            // copied and marked: the old database is never read again, only left behind
            console.error('[storage] could not delete the old database', error);
        }
        return old?.[PROJECT_KEY];
    };

    const afterSave = (doc: ProjectDoc) => {
        removeLegacyDraw();
        // an older write finishing late must not remove a newer rescue copy
        if (rescueAt !== null && (doc.savedAt ?? '') >= rescueAt) removeRescue();
    };

    return {
        /** Swap the backend (tests). Old layouts are not adopted from then on. */
        useBackend(next: KeyValueBackend) {
            resolved = { ...current(), backend: next, legacy: null };
        },

        /**
         * The saved project (or its rescue copy when that is newer: the last write before an unload
         * did not commit, BUG-292), else the pre-project single canvas, else null.
         */
        async load(): Promise<StoredBoard | null> {
            let raw = await readSaved();
            if (raw === undefined) raw = await adoptLegacyStore();
            const rescued = readRescue();
            if (rescued) {
                rescueAt = rescued.savedAt ?? null; // kept until a newer save works
                const saved = isProjectDoc(raw) ? (raw.savedAt ?? '') : '';
                if (rescued.savedAt! > saved) return { kind: 'project', project: rescued };
            }
            if (isProjectDoc(raw)) return { kind: 'project', project: raw };
            const legacy = readLegacyDraw();
            return legacy ? { kind: 'legacy', canvasJSON: legacy } : null;
        },

        async save(doc: ProjectDoc): Promise<void> {
            const { backend } = current();
            try {
                await split.write(backend, doc);
            } catch (error) {
                // no SubtleCrypto (plain http), or a part did not fit: save it whole, as before
                console.warn('[storage] could not save by parts', error);
                await backend.set(PROJECT_KEY, doc);
            }
            afterSave(doc);
        },

        /**
         * The whole board in one write that starts at once: for a tab that is being hidden or closed,
         * where a save by parts could be cut off before its index is written.
         */
        async saveWhole(doc: ProjectDoc): Promise<void> {
            await current().backend.set(PROJECT_KEY, doc);
            afterSave(doc);
        },

        /**
         * Synchronous copy of `doc` for the page that is unloading (BUG-292). False when there is no
         * synchronous store, the board is too large (`RESCUE_MAX_CHARS`) or the write failed.
         */
        rescue(doc: ProjectDoc): boolean {
            const prefs = current().prefs;
            if (!prefs || typeof doc.savedAt !== 'string') return false;
            try {
                const json = JSON.stringify(doc);
                if (json.length > RESCUE_MAX_CHARS || !prefs.set(RESCUE_KEY, json)) return false;
                rescueAt = doc.savedAt;
                return true;
            } catch {
                return false;
            }
        },

        /**
         * Keeps a saved board that could not be opened under its own key, so the next autosave
         * (which starts from an empty board) cannot overwrite the only copy (BUG-154).
         */
        async keepUnreadable(saved: unknown): Promise<void> {
            await current().backend.set(UNREADABLE_KEY, saved);
        },

        async clear(): Promise<void> {
            await split.clear(current().backend);
            await current().backend.delete(PROJECT_KEY);
            removeLegacyDraw();
            removeRescue();
        },
    };
}

export type ProjectStorage = ReturnType<typeof createProjectStorage>;
