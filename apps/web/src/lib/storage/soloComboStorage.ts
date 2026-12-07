import { createLibrary } from './libraryStorage';
import type { KeyValueBackend } from './types';

/**
 * Solo combos (docs/COMBAT_PACK.md §10.2): the user's own move sequences for one fighter. Values are returned
 * unvalidated: the solo combo slice parses them (`parseSavedSoloCombo`), and entries it cannot read are kept.
 */
export const SOLO_COMBO_LIBRARY_KEY = 'soloCombos';

export function createSoloComboStorage(backend: () => KeyValueBackend) {
    const lib = createLibrary(backend, SOLO_COMBO_LIBRARY_KEY);
    return {
        loadLibrary: lib.load,
        /** Adds the combo or replaces the one with its id. */
        upsert: lib.upsert,
        remove: lib.remove,
    };
}
