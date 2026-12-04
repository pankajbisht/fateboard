import { createLibrary } from './libraryStorage';
import type { KeyValueBackend } from './types';

/**
 * My templates: pages the user saved to start from again. Values are returned unvalidated: the page templates slice
 * parses them, and entries it cannot read are kept.
 */
export const PAGE_TEMPLATE_KEY = 'pageTemplates';

export function createPageTemplateStorage(backend: () => KeyValueBackend) {
    const lib = createLibrary(backend, PAGE_TEMPLATE_KEY);
    return {
        loadLibrary: lib.load,
        /** Adds the template or replaces the one with its id. */
        upsert: lib.upsert,
        remove: lib.remove,
    };
}

export type PageTemplateStorage = ReturnType<typeof createPageTemplateStorage>;
