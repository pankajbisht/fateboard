/** Macros kept in this browser (localStorage, so jsdom; the recorder itself: createMacroSlice.test.ts). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHarness } from '@/test/sliceHarness';
import { createMacroSlice } from '../createMacroSlice';

const showToast = vi.fn();
const session = () =>
    createHarness([createMacroSlice as never], {
        commands: ['duplicate', 'flip-x'].map((id) => ({ id, handler: () => undefined })),
        showToast,
    }).get;

beforeEach(() => {
    localStorage.clear();
    showToast.mockClear();
});

describe('saved macros', () => {
    it('save, load in a new session; the same name replaces', () => {
        const get = session();
        expect(get().saveMacro('Empty')).toBe(false); // nothing to save
        get().addMacroStep('duplicate');
        expect(get().saveMacro('  Row of stars ')).toBe(true);
        get().addMacroStep('flip-x');
        expect(get().saveMacro('row of stars')).toBe(true);

        const later = session();
        expect(later().savedMacros.map((m: { name: string }) => m.name)).toEqual(['row of stars']);
        expect(later().macroSteps).toEqual([]);
        expect(later().loadMacro(later().savedMacros[0].id)).toBe(true);
        expect(later().macroSteps).toEqual(['duplicate', 'flip-x']);
    });

    it('Remove offers Undo', () => {
        const get = session();
        get().addMacroStep('duplicate');
        get().saveMacro('One');
        expect(get().removeSavedMacro(get().savedMacros[0].id)).toBe(true);
        expect(session()().savedMacros).toEqual([]);
        showToast.mock.calls[0][0].onAction();
        expect(session()().savedMacros).toHaveLength(1);
    });

    it('a full browser storage is reported and nothing is listed', () => {
        const get = session();
        get().addMacroStep('duplicate');
        const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(get().saveMacro('One')).toBe(false);
        full.mockRestore();
        expect(get().savedMacros).toEqual([]);
        expect(showToast.mock.calls[0][0].message).toMatch(/could not save/i);
    });
});
