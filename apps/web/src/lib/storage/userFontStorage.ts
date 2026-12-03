import { createLibrary } from './libraryStorage';
import type { KeyValueBackend } from './types';

/** Fonts the user added (the font file as a `data:` URL), returned unvalidated: the user fonts slice checks them. */
export const USER_FONT_KEY = 'userFonts';

export function createUserFontStorage(backend: () => KeyValueBackend) {
    const lib = createLibrary(backend, USER_FONT_KEY);
    return { loadLibrary: lib.load, upsert: lib.upsert, remove: lib.remove };
}

export type UserFontStorage = ReturnType<typeof createUserFontStorage>;
