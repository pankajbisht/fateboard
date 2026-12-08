import type { SavedSoloCombo } from '@/character/acting/soloCombo';
import { soloComboStorage } from '@/lib/storage';
import type { SliceCreator } from '../types';

/**
 * The user's own solo combos (docs/COMBAT_PACK.md §10.2), kept in the project database next to the presets. The
 * move data loads on first use (the store never imports it statically). Failures are toasts and falsy results.
 */
export interface SoloComboSlice {
    soloCombos: SavedSoloCombo[];
    loadSoloCombos: () => Promise<void>;
    /** saves a combo (a second save with the same id replaces it) */
    saveSoloCombo: (combo: SavedSoloCombo) => Promise<boolean>;
    deleteSoloCombo: (id: string) => Promise<boolean>;
}

interface Peers {
    showToast?: (o: { message: string }) => void;
}

export const createSoloComboSlice: SliceCreator<SoloComboSlice> = (set, get) => {
    const toast = (message: string) => (get() as Peers).showToast?.({ message });
    const code = () => import('@/character/acting/soloCombo');

    /** Runs a storage call and shows what it returns; false (and `failed` told to the user) when it fails. */
    const apply = async (call: () => Promise<unknown[]>, failed: string) => {
        try {
            const { parseSavedSoloCombo } = await code();
            const raw = await call();
            const soloCombos = raw
                .map((x) => parseSavedSoloCombo(x))
                .filter((x): x is SavedSoloCombo => !!x);
            set({ soloCombos }, false, 'soloCombo/library');
            return true;
        } catch (err) {
            console.error('[soloCombo]', failed, err);
            toast(failed);
            return false;
        }
    };

    return {
        soloCombos: [],
        loadSoloCombos: async () => {
            await apply(() => soloComboStorage.loadLibrary(), 'Could not read your combos.');
        },
        saveSoloCombo: async (combo) => {
            const ok = await apply(
                () => soloComboStorage.upsert(combo),
                'Could not save the combo.',
            );
            if (ok) toast(`Saved the combo "${combo.name}"`);
            return ok;
        },
        deleteSoloCombo: (id) =>
            apply(() => soloComboStorage.remove(id), 'Could not delete the combo.'),
    };
};
