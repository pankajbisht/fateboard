import { createLibrary } from './libraryStorage';
import type { KeyValueBackend } from './types';

/**
 * Library clipboard storage (docs/LIBRARY.md L2): the clip items, in the project database. Values are returned
 * unvalidated: the clipboard slice parses them (`parseClip`). Changes are read-modify-write (`update`), so a
 * failed read never replaces the stored list.
 */
export const CLIP_LIBRARY_KEY = 'clipLibrary';

export function createClipStorage(backend: () => KeyValueBackend) {
    const lib = createLibrary(backend, CLIP_LIBRARY_KEY);
    return {
        loadLibrary: lib.load,
        /** Applies `fn` to the stored list and writes the result; resolves to it. */
        update: lib.update,
        remove: lib.remove,
    };
}

export type ClipStorage = ReturnType<typeof createClipStorage>;
