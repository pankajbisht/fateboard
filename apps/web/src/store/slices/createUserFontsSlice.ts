import { cache, type Canvas, type FabricObject, type FabricText } from 'fabric';
import { userFontStorage } from '@/lib/storage';
import {
    MAX_FONT_BYTES,
    fontNameOf,
    freeFontName,
    isUserFont,
    registerUserFont,
    type UserFont,
} from '@/lib/fonts/userFonts';
import { FONT_OPTIONS, firstFontFamily } from '@/lib/utils/shapeFonts';
import { allTexts } from '@/lib/canvas/pageTexts';
import type { SliceCreator } from '../types';
import type { ToastOptions } from './createDialogSlice';

/** Fonts the user added (2026-12-03), kept in this browser; a project only stores the family name. */
export interface UserFontsSlice {
    userFonts: Pick<UserFont, 'id' | 'name'>[];
    /** Registers the saved fonts and draws the board again with them. Runs by itself with the first board. */
    loadUserFonts: () => Promise<void>;
    /** The new family name, or null (a message says why). */
    addUserFont: (file: File) => Promise<string | null>;
    removeUserFont: (id: string) => Promise<boolean>;
}

type Peers = {
    canvas?: Canvas | null;
    fitTextShape?: (shape: FabricObject) => void;
    showToast?: (o: ToastOptions) => void;
};

const readAsDataURL = (file: Blob) =>
    new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error('unreadable file'));
        reader.readAsDataURL(file);
    });

export const createUserFontsSlice: SliceCreator<UserFontsSlice> = (set, get, store) => {
    const peers = () => get() as unknown as Peers;
    const toast = (message: string) => peers().showToast?.({ message });
    const faces = new Map<string, FontFace>();
    let loaded: Promise<void> | null = null;

    const list = (fonts: Pick<UserFont, 'id' | 'name'>[]) =>
        set({ userFonts: fonts.map(({ id, name }) => ({ id, name })) }, false, 'userFonts/list');

    /** Widths measured with the fallback font are wrong once the real one is there. */
    const redraw = (names: readonly string[]) => {
        const { canvas, fitTextShape } = peers();
        if (!canvas || !names.length) return;
        const families = new Set(names.map((n) => n.toLowerCase()));
        names.forEach((n) => cache.clearFontCache(n));
        for (const { text, shape } of allTexts(canvas.getObjects())) {
            if (!families.has(firstFontFamily((text as FabricText).fontFamily))) continue;
            text.initDimensions();
            text.setCoords();
            if (shape) fitTextShape?.(shape);
        }
        canvas.requestRenderAll();
    };

    store?.subscribe?.((s: Peers) => {
        if (s.canvas && !loaded) void get().loadUserFonts();
    });

    return {
        userFonts: [],

        loadUserFonts: () =>
            (loaded ??= (async () => {
                try {
                    const fonts = (await userFontStorage.loadLibrary()).filter(isUserFont);
                    const ready: UserFont[] = [];
                    for (const font of fonts)
                        try {
                            faces.set(font.id, await registerUserFont(font));
                            ready.push(font);
                        } catch (err) {
                            console.error(`[userFonts] "${font.name}" could not be read`, err);
                        }
                    list(ready);
                    redraw(ready.map((f) => f.name));
                } catch (err) {
                    // like any missing font: text keeps its fallback. Adding one still reads the list first.
                    console.warn('[userFonts] not read', err);
                }
            })()),

        addUserFont: async (file) => {
            if (file.size > MAX_FONT_BYTES) {
                toast(`"${file.name}" is larger than ${MAX_FONT_BYTES / 1024 / 1024} MB.`);
                return null;
            }
            const taken = [
                ...FONT_OPTIONS.map((o) => o.label),
                ...get().userFonts.map((f) => f.name),
            ];
            const font: UserFont = {
                id: crypto.randomUUID(),
                name: freeFontName(fontNameOf(file.name), taken),
                data: '',
            };
            try {
                font.data = await readAsDataURL(file);
                faces.set(font.id, await registerUserFont(font));
            } catch (err) {
                console.error('[userFonts] not a font', err);
                toast(`"${file.name}" is not a font this browser can read.`);
                return null;
            }
            list([...get().userFonts, font]);
            try {
                await userFontStorage.upsert(font);
            } catch (err) {
                console.error('[userFonts] not saved', err);
                toast(`"${font.name}" works until you close this tab: it could not be saved.`);
            }
            return font.name;
        },

        removeUserFont: async (id) => {
            const font = get().userFonts.find((f) => f.id === id);
            if (!font) return false;
            try {
                await userFontStorage.remove(id);
            } catch (err) {
                console.error('[userFonts] not removed', err);
                toast('Could not remove the font.');
                return false;
            }
            const face = faces.get(id);
            if (face) document.fonts.delete(face);
            faces.delete(id);
            list(get().userFonts.filter((f) => f.id !== id));
            redraw([font.name]);
            return true;
        },
    };
};
