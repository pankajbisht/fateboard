import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userFontStorage } from '@/lib/storage';
import { fontNameOf, freeFontName, type UserFont } from '@/lib/fonts/userFonts';
import { createHarness } from '@/test/sliceHarness';
import { createUserFontsSlice } from '../createUserFontsSlice';

const fonts = { add: vi.fn(), delete: vi.fn() };
const load = vi.fn(() => Promise.resolve());
const showToast = vi.fn();
const setup = () => createHarness([createUserFontsSlice as never], { canvas: null, showToast }).get;
const file = (name = 'Brand_Sans-Bold.woff2') => new File(['font'], name);

beforeEach(async () => {
    for (const f of await userFontStorage.loadLibrary())
        await userFontStorage.remove((f as UserFont).id);
    vi.stubGlobal(
        'FontFace',
        class {
            load = load;
        },
    );
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
    [fonts.add, fonts.delete, showToast].forEach((m) => m.mockClear());
    load.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'fonts');
});

describe('user fonts', () => {
    it('a family name is safe in a CSS font list and never hides another family', () => {
        expect(fontNameOf('Brand_Sans-Bold.woff2')).toBe('Brand Sans Bold');
        expect(fontNameOf(`"a", b.ttf`)).toBe('a b');
        expect(fontNameOf('!!!.otf')).toBe('My font');
        expect(freeFontName('Inter', ['inter', 'Inter 2'])).toBe('Inter 3');
    });

    it('adds a font, keeps it for the next visit and removes it', async () => {
        const get = setup();
        expect(await get().addUserFont(file())).toBe('Brand Sans Bold');
        expect(fonts.add).toHaveBeenCalledTimes(1);

        const later = setup();
        await later().loadUserFonts();
        expect(later().userFonts.map((f: UserFont) => f.name)).toEqual(['Brand Sans Bold']);
        expect(await later().removeUserFont(later().userFonts[0].id)).toBe(true);
        expect(fonts.delete).toHaveBeenCalledTimes(1);
        expect(await userFontStorage.loadLibrary()).toEqual([]);
    });

    it('says so when the file is not a font, and keeps nothing', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        load.mockRejectedValue(new Error('OTS parsing error'));
        const get = setup();
        expect(await get().addUserFont(file('notes.ttf'))).toBeNull();
        expect(get().userFonts).toEqual([]);
        expect(showToast.mock.calls[0]![0].message).toMatch(/not a font/);
        expect(await userFontStorage.loadLibrary()).toEqual([]);
        vi.restoreAllMocks();
    });

    it('a list that could not be read at startup is never replaced by adding a font', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await setup()().addUserFont(file('Old.ttf'));
        const read = vi
            .spyOn(userFontStorage, 'loadLibrary')
            .mockRejectedValue(new Error('disk error'));
        const get = setup();
        await get().loadUserFonts(); // does not throw
        expect(get().userFonts).toEqual([]);
        read.mockRestore();
        await get().addUserFont(file('New.ttf'));
        const names = (await userFontStorage.loadLibrary()).map((f) => (f as UserFont).name);
        expect(names).toEqual(['Old', 'New']);
        vi.restoreAllMocks();
    });
});
