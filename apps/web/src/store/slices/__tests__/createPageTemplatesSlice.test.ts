import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pageTemplateStorage } from '@/lib/storage';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createHarness } from '@/test/sliceHarness';
import { createPageSlice } from '../createPageSlice';
import { createPagesSlice } from '../createPagesSlice';
import { createPageTemplatesSlice, type PageTemplate } from '../createPageTemplatesSlice';

beforeEach(async () => {
    // the in-memory project database outlives a test
    for (const t of await pageTemplateStorage.loadLibrary())
        await pageTemplateStorage.remove((t as PageTemplate).id);
    vi.restoreAllMocks();
});

const setup = () => {
    const showToast = vi.fn();
    const canvas = createFakeCanvas([
        { type: 'path', id: 'stroke', isFreehand: true },
        { type: 'group', id: 'table', tableData: { cols: [1] } },
    ]);
    const h = createHarness(
        [createPageSlice, createPagesSlice, createPageTemplatesSlice] as never[],
        { canvas, cw: 800, ch: 600, drawBackground: () => undefined, showToast },
    );
    h.get().initPages();
    return { h, canvas, showToast };
};
const ids = (canvas: ReturnType<typeof createFakeCanvas>) => canvas.getObjects().map((o) => o.id);

describe('page templates slice (My templates)', () => {
    it('saves the open page with every object and starts a new page from it', async () => {
        const { h, canvas } = setup();
        expect(await h.get().savePageTemplate('Cover')).toBe(true);
        canvas.remove(...canvas.getObjects()); // the open page changes after saving

        const id = h.get().pageTemplates[0].id;
        expect(await h.get().addPageFromTemplate(id)).toBe(true);

        expect(h.get().pages.map((p: { name: string }) => p.name)).toEqual(['Page 1', 'Cover']);
        expect(h.get().currentPageId).toBe(h.get().pages[1].id);
        expect(ids(canvas)).toEqual(['stroke', 'table']); // not only rectangles and text
        expect(h.get().pages[0].canvasJSON.objects).toEqual([]); // the page before is untouched
    });

    it('leaves out what belongs to one project: note pins and the master page link', async () => {
        const { h } = setup();
        const pages = h.get().captureProject().pages;
        pages[0].canvasJSON = {
            ...pages[0].canvasJSON,
            pageNotes: [{ id: 'n' }],
            masterId: 'm',
            docLayers: ['kept'],
        };
        h.set({ captureProject: () => ({ pages }) });
        await h.get().savePageTemplate();
        const json = h.get().pageTemplates[0].page.canvasJSON;
        expect(json).not.toHaveProperty('pageNotes');
        expect(json).not.toHaveProperty('masterId');
        expect(json.docLayers).toEqual(['kept']);
    });

    it('is read back from storage, skipping entries it cannot read', async () => {
        const { h } = setup();
        await h.get().savePageTemplate();
        await pageTemplateStorage.upsert({ id: 'broken' });
        const again = setup().h;
        await again.get().loadPageTemplates();
        expect(again.get().pageTemplatesStatus).toBe('ready');
        expect(again.get().pageTemplates.map((t: PageTemplate) => t.name)).toEqual(['Page 1']);
        expect(await pageTemplateStorage.loadLibrary()).toHaveLength(2); // kept, not deleted
    });

    it('renames, and Remove offers Undo', async () => {
        const { h, showToast } = setup();
        await h.get().savePageTemplate();
        const { id } = h.get().pageTemplates[0];
        expect(await h.get().renamePageTemplate(id, '  Poster ')).toBe(true);
        expect(h.get().pageTemplates[0].name).toBe('Poster');
        expect(await h.get().removePageTemplate(id)).toBe(true);
        expect(h.get().pageTemplates).toEqual([]);
        showToast.mock.calls.at(-1)![0].onAction();
        await vi.waitFor(() => expect(h.get().pageTemplates).toHaveLength(1));
    });

    it('says so when the browser refuses to save', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.spyOn(pageTemplateStorage, 'upsert').mockRejectedValue(new Error('full'));
        const { h, showToast } = setup();
        expect(await h.get().savePageTemplate()).toBe(false);
        expect(h.get().pageTemplates).toEqual([]);
        expect(showToast.mock.calls.at(-1)![0].message).toMatch(/could not save/i);
    });
});
