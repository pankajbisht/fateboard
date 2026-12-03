import { readLocalList, writeLocalList } from '@/lib/storage';

/** A macro kept in this browser (`fateboard:macros`): a name and its command ids. */
export interface SavedMacro {
    id: string;
    name: string;
    steps: string[];
}

const LIST = 'macros';
export const MACRO_NAME_MAX = 60;

const isSavedMacro = (v: unknown): v is SavedMacro => {
    const m = v as Partial<SavedMacro> | null;
    return (
        !!m &&
        typeof m.id === 'string' &&
        typeof m.name === 'string' &&
        Array.isArray(m.steps) &&
        m.steps.every((s) => typeof s === 'string')
    );
};

export const readSavedMacros = (): SavedMacro[] => readLocalList(LIST, isSavedMacro);
/** False when the browser refused (storage full or blocked). */
export const writeSavedMacros = (list: readonly SavedMacro[]): boolean =>
    writeLocalList(LIST, list);

/** The list with `steps` under `name`: the same name (any case) replaces its macro, a new one goes on top. */
export function withMacro(list: SavedMacro[], name: string, steps: string[]): SavedMacro[] {
    const clean = name.trim().slice(0, MACRO_NAME_MAX);
    const same = list.find((m) => m.name.toLowerCase() === clean.toLowerCase());
    if (same) return list.map((m) => (m === same ? { ...m, name: clean, steps } : m));
    return [{ id: crypto.randomUUID(), name: clean, steps }, ...list];
}
