import type { SliceCreator } from '../types';
/** A runnable command (keyboard shortcut / command palette entry). */
export interface CommandEntry {
    id: string;
    label?: string;
    title?: string;
    description?: string;
    shortcut?: string;
    /** Extra key combos that run the same command (e.g. Delete next to Backspace, BUG-103). */
    keys?: string[];
    /** false = the key is not handled at all (the browser keeps it, no preventDefault). */
    enabled?: () => boolean;
    /** Also runs while typing on the canvas (Fabric's hidden textarea), e.g. ⌘B (BUG-096). */
    allowWhileTyping?: boolean;
    /** The browser's own event runs it, not the keydown (Ctrl+V = `paste` event, `useBoardFiles`). */
    browserEvent?: boolean;
    /** May return a promise (duplicate, paste, undo…): Macro playback waits for it. */
    handler: () => unknown;
    /** false = never part of a Macro (file new / open / save would replay downloads and dialogs). */
    macro?: boolean;
    [key: string]: unknown;
}

export interface CommandSlice {
    commands: CommandEntry[];
    runCommand: (id: string) => void;
    /** Resolves once `commands` is filled (see the note in the creator). */
    loadCommands: () => Promise<void>;
}

type SliceSet = Parameters<SliceCreator<CommandSlice>>[0];
type SliceGet = Parameters<SliceCreator<CommandSlice>>[1];

type ConfigCommand = {
    id: string;
    handler: (ctx: { get: SliceGet; set: SliceSet }) => unknown;
};

export const createCommandSlice = (
    set: SliceSet,
    get: SliceGet,
    _store?: unknown,
): CommandSlice => {
    const build = (registry: ConfigCommand[]): CommandEntry[] =>
        registry.map((cmd) => ({
            ...(cmd as unknown as Record<string, unknown>),
            id: cmd.id,
            handler: () => cmd.handler({ get, set }),
        }));

    // The command registry is imported lazily. Its toolbar configs import the store, so a static import
    // here made `store/index.ts` <-> slices circular: importing any slice module before the store crashed
    // with "Cannot access 'createCanvasSlice' before initialization". Commands are ready one tick after the
    // store is created, long before the first keystroke.
    let loading: Promise<void> | null = null;
    const loadCommands = () => {
        loading ??= import('../../components/config/commandConfig.tsx')
            .then((m) => set({ commands: build(m.commandRegistry as unknown as ConfigCommand[]) }))
            .catch((error) =>
                console.error('[commands] failed to load the command registry', error),
            );
        return loading;
    };
    void loadCommands();

    return {
        commands: [],

        runCommand: (id) => {
            const cmd = get().commands.find((c: CommandEntry) => c.id === id);
            if (!cmd) return;
            cmd.handler();
            get().recordMacroStep?.(id); // Macro slice: kept only while recording
        },

        loadCommands,
    };
};
