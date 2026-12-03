import type { SliceCreator } from '../types';
import type { CommandEntry } from './createCommandSlice';
import type { ToastOptions } from './createDialogSlice';
import { readSavedMacros, withMacro, writeSavedMacros, type SavedMacro } from './macro/savedMacros';

/**
 * Macros: a list of command ids (the same commands as keyboard shortcuts, `commandRegistry`) that can be
 * replayed on the current selection. Steps are recorded from `runCommand` while recording, or added by hand
 * from the Macro panel. The steps being edited last for the session; `saveMacro` keeps them in this browser
 * (`savedMacros`), not in the document.
 */
export interface MacroSlice {
    macroSteps: string[];
    macroRecording: boolean;
    macroPlaying: boolean;
    startMacroRecording: () => void;
    stopMacroRecording: () => void;
    /** called by `runCommand` after every command; keeps it only while recording */
    recordMacroStep: (id: string) => void;
    addMacroStep: (id: string) => void;
    removeMacroStep: (index: number) => void;
    clearMacro: () => void;
    /** runs every step `times` times, in order; resolves to the number of steps that ran */
    playMacro: (times?: number) => Promise<number>;
    savedMacros: SavedMacro[];
    /** Keeps the steps under this name (the same name replaces it); false when there is nothing to save. */
    saveMacro: (name: string) => boolean;
    /** Puts a saved macro's steps in the list, ready to play. */
    loadMacro: (id: string) => boolean;
    /** Removes it; a toast offers Undo. */
    removeSavedMacro: (id: string) => boolean;
}

export const MACRO_MAX_TIMES = 50;

export const createMacroSlice: SliceCreator<MacroSlice> = (set, get) => {
    /** A command a macro may hold: exists and is not opted out (`macro: false`: file new / open / save). */
    const find = (id: string): CommandEntry | undefined =>
        (get().commands as CommandEntry[] | undefined)?.find(
            (c) => c.id === id && c.macro !== false,
        );

    const toast = (o: ToastOptions) =>
        (get() as unknown as { showToast?: (o: ToastOptions) => void }).showToast?.(o);
    /** Storage first: the panel never lists a macro the browser did not keep. */
    const keep = (list: SavedMacro[]) => {
        if (!writeSavedMacros(list)) {
            toast({ message: 'Could not save the macros. The browser storage may be full.' });
            return false;
        }
        set({ savedMacros: list }, false, 'macro/saved');
        return true;
    };

    return {
        savedMacros: readSavedMacros(),

        saveMacro: (name) => {
            const steps: string[] = get().macroSteps;
            if (!name.trim() || !steps.length) return false;
            return keep(withMacro(get().savedMacros, name, [...steps]));
        },

        loadMacro: (id) => {
            const macro = get().savedMacros.find((m: SavedMacro) => m.id === id);
            if (!macro || get().macroPlaying) return false;
            set({ macroSteps: [...macro.steps], macroRecording: false }, false, 'macro/load');
            return true;
        },

        removeSavedMacro: (id) => {
            const before: SavedMacro[] = get().savedMacros;
            const macro = before.find((m) => m.id === id);
            if (!macro || !keep(before.filter((m) => m.id !== id))) return false;
            toast({
                message: `Removed the macro "${macro.name}"`,
                actionLabel: 'Undo',
                onAction: () => keep([macro, ...get().savedMacros.filter((m) => m.id !== id)]),
            });
            return true;
        },

        macroSteps: [],
        macroRecording: false,
        macroPlaying: false,

        startMacroRecording: () =>
            set({ macroSteps: [], macroRecording: true }, false, 'macro/startRecording'),

        stopMacroRecording: () => set({ macroRecording: false }, false, 'macro/stopRecording'),

        recordMacroStep: (id) => {
            if (!get().macroRecording || get().macroPlaying || !find(id)) return;
            set({ macroSteps: [...get().macroSteps, id] }, false, 'macro/recordStep');
        },

        addMacroStep: (id) => {
            if (!find(id)) return;
            set({ macroSteps: [...get().macroSteps, id] }, false, 'macro/addStep');
        },

        removeMacroStep: (index) =>
            set(
                { macroSteps: get().macroSteps.filter((_: string, i: number) => i !== index) },
                false,
                'macro/removeStep',
            ),

        clearMacro: () => set({ macroSteps: [], macroRecording: false }, false, 'macro/clear'),

        playMacro: async (times = 1) => {
            if (get().macroPlaying) return 0;
            const steps: string[] = get().macroSteps;
            const rounds = Math.min(MACRO_MAX_TIMES, Math.max(1, Math.round(times) || 1));
            set({ macroPlaying: true, macroRecording: false }, false, 'macro/play');
            let ran = 0;
            // stop when the user switches page or the canvas is replaced between (async) steps
            const { canvas, currentPageId } = get();
            const moved = () =>
                get().canvas !== canvas ||
                get().currentPageId !== currentPageId ||
                !!get().isPageSwitching;
            try {
                for (let r = 0; r < rounds && !moved(); r++) {
                    for (const id of steps) {
                        if (moved()) break;
                        const cmd = find(id);
                        if (!cmd || (cmd.enabled && !cmd.enabled())) continue;
                        try {
                            // some handlers are async (duplicate, paste); wait so steps stay in order
                            await Promise.resolve(cmd.handler());
                            ran++;
                        } catch (error) {
                            console.error('[macro] step failed:', id, error);
                        }
                    }
                }
            } finally {
                set({ macroPlaying: false }, false, 'macro/playDone');
            }
            return ran;
        },
    };
};
