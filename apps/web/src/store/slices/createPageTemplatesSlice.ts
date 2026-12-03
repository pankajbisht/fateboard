import { pageTemplateStorage } from '@/lib/storage';
import type { SliceCreator } from '../types';
import type { ToastOptions } from './createDialogSlice';
import type { Page, PageSeed } from './createPagesSlice';

/** A page the user saved as a template: the whole page (every object, layers, setup, animation), not a summary. */
export interface PageTemplate {
    id: string;
    name: string;
    thumbnail?: string;
    page: PageSeed;
    createdAt: number;
}

export interface PageTemplatesSlice {
    /** Newest first. */
    pageTemplates: PageTemplate[];
    pageTemplatesStatus: 'idle' | 'loading' | 'ready' | 'error';
    loadPageTemplates: () => Promise<void>;
    /** Saves the open page; the page's own name when none is given. Never throws. */
    savePageTemplate: (name?: string) => Promise<boolean>;
    /** Adds the template as a new page after the open one: the open page is never touched. */
    addPageFromTemplate: (id: string) => Promise<boolean>;
    renamePageTemplate: (id: string, name: string) => Promise<boolean>;
    /** Removes it; a toast offers Undo. */
    removePageTemplate: (id: string) => Promise<boolean>;
}

/** Belong to one project only: note pins, and the link to (or role as) a master page. */
const PROJECT_ONLY = ['pageNotes', 'masterId', 'pageRole'] as const;

const isPageTemplate = (v: unknown): v is PageTemplate => {
    const t = v as Partial<PageTemplate> | null;
    return (
        !!t &&
        typeof t.id === 'string' &&
        typeof t.name === 'string' &&
        !!t.page?.canvasJSON &&
        typeof t.page.canvasJSON === 'object'
    );
};

const newestFirst = (list: unknown[]) =>
    list.filter(isPageTemplate).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

type Peers = PageTemplatesSlice & {
    currentPageId: string | null;
    captureProject?: () => { pages: unknown[] } | null;
    addPage?: (afterId?: string, seed?: PageSeed) => Promise<string | null>;
    showToast?: (o: ToastOptions) => void;
};

export const createPageTemplatesSlice: SliceCreator<PageTemplatesSlice> = (set, get) => {
    const peers = () => get() as unknown as Peers;
    const toast = (message: string) => peers().showToast?.({ message });
    const show = (list: unknown[]) =>
        set(
            { pageTemplates: newestFirst(list), pageTemplatesStatus: 'ready' },
            false,
            'pageTemplates/list',
        );
    /** Writes, then shows what is stored; false (and a message) when it could not be written. */
    const change = async (write: () => Promise<unknown[]>, failed: string) => {
        try {
            show(await write());
            return true;
        } catch (err) {
            console.error('[pageTemplates] not saved', err);
            toast(failed);
            return false;
        }
    };

    return {
        pageTemplates: [],
        pageTemplatesStatus: 'idle',

        loadPageTemplates: async () => {
            set({ pageTemplatesStatus: 'loading' }, false, 'pageTemplates/loading');
            try {
                show(await pageTemplateStorage.loadLibrary());
            } catch (err) {
                console.error('[pageTemplates] not read', err);
                set({ pageTemplatesStatus: 'error' }, false, 'pageTemplates/error');
            }
        },

        savePageTemplate: async (name) => {
            const { captureProject, currentPageId } = peers();
            const page = (captureProject?.()?.pages as Page[] | undefined)?.find(
                (p) => p.id === currentPageId,
            );
            if (!page?.canvasJSON) return false;
            const canvasJSON = { ...page.canvasJSON };
            for (const key of PROJECT_ONLY) delete canvasJSON[key];
            const title = (name?.trim() || page.name).slice(0, 120);
            const template: PageTemplate = {
                id: crypto.randomUUID(),
                name: title,
                ...(page.thumbnail ? { thumbnail: page.thumbnail } : {}),
                page: structuredClone({
                    canvasJSON,
                    thumbnail: page.thumbnail,
                    format: page.format,
                    orientation: page.orientation,
                    customSize: page.customSize,
                    background: page.background,
                    animation: page.animation,
                    preset: page.preset,
                }),
                createdAt: Date.now(),
            };
            const ok = await change(
                () => pageTemplateStorage.upsert(template),
                'Could not save the template. The browser storage may be full.',
            );
            if (ok) toast(`Saved "${title}" to My templates`);
            return ok;
        },

        addPageFromTemplate: async (id) => {
            const t = get().pageTemplates.find((x) => x.id === id);
            if (!t) return false;
            const added = await peers().addPage?.(undefined, {
                ...structuredClone(t.page),
                name: t.name,
            });
            if (!added) toast(`Could not add "${t.name}".`);
            return !!added;
        },

        renamePageTemplate: async (id, name) => {
            const t = get().pageTemplates.find((x) => x.id === id);
            const clean = name.trim().slice(0, 120);
            if (!t || !clean) return false;
            return change(
                () => pageTemplateStorage.upsert({ ...t, name: clean }),
                'Could not rename the template.',
            );
        },

        removePageTemplate: async (id) => {
            const t = get().pageTemplates.find((x) => x.id === id);
            if (!t) return false;
            const ok = await change(
                () => pageTemplateStorage.remove(id),
                'Could not remove the template.',
            );
            if (ok)
                peers().showToast?.({
                    message: `Removed "${t.name}" from My templates`,
                    actionLabel: 'Undo',
                    onAction: () =>
                        void change(
                            () => pageTemplateStorage.upsert(t),
                            'Could not bring the template back.',
                        ),
                });
            return ok;
        },
    };
};
