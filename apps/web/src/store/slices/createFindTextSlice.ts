import type { Canvas, FabricObject } from 'fabric';
import { countInJson, findMatches, replaceEdits, type FindOptions } from '@/lib/text/findText';
import { allTexts, type PageText } from '@/lib/canvas/pageTexts';
import { isTable, layoutTable } from '@/lib/table/tableGroup';
import type { SliceCreator } from '../types';
import { applyListChange } from './text/textFormat';

/** Find and replace in the texts of the open page (2026-12-03); other pages are counted, not changed. */
export interface FindTextSlice {
    /** Matches on the open page and, per other page that has some, how many. */
    countText: (query: string, o?: FindOptions) => TextCount;
    /** Selects the object with the next match after the selected one, and shows it; false = no match. */
    findNextText: (query: string, o?: FindOptions) => boolean;
    /** Replaces every match on the open page (locked objects stay): how many. One undo step. */
    replaceAllText: (query: string, by: string, o?: FindOptions) => number;
}
export interface TextCount {
    here: number;
    pages: { id: string; name: string; count: number }[];
}

type Peers = {
    canvas?: Canvas | null;
    pages?: { id: string; name: string; canvasJSON?: unknown }[];
    currentPageId?: string | null;
    closeShapeTextEditor?: (commit?: boolean) => void;
    fitTextShape?: (shape: FabricObject) => void;
    centerViewOn?: (p: { x: number; y: number }) => void;
    saveState?: (immediate?: boolean) => void;
    persist?: () => void;
};
const locked = (o: FabricObject) => !!(o as FabricObject & { _locked?: boolean })._locked;

export const createFindTextSlice: SliceCreator<FindTextSlice> = (_set, get) => {
    const peers = () => get() as unknown as Peers;
    const texts = (): PageText[] => allTexts(peers().canvas?.getObjects() ?? []);

    return {
        countText: (query, o = {}) => {
            const { pages = [], currentPageId } = peers();
            return {
                here: texts().reduce((n, t) => n + findMatches(t.text.text, query, o).length, 0),
                pages: pages.flatMap((p) => {
                    const count = p.id === currentPageId ? 0 : countInJson(p.canvasJSON, query, o);
                    return count ? [{ id: p.id, name: p.name, count }] : [];
                }),
            };
        },

        findNextText: (query, o = {}) => {
            const { canvas, centerViewOn } = peers();
            const hits = [
                ...new Set(
                    texts()
                        .filter((t) => t.top.visible && findMatches(t.text.text, query, o).length)
                        .map((t) => t.top),
                ),
            ];
            if (!canvas || !hits.length) return false;
            const next = hits[(hits.indexOf(canvas.getActiveObject()!) + 1) % hits.length]!;
            canvas.discardActiveObject();
            if (next.selectable) canvas.setActiveObject(next);
            centerViewOn?.(next.getCenterPoint());
            canvas.requestRenderAll();
            return true;
        },

        replaceAllText: (query, by, o = {}) => {
            const p = peers();
            if (!p.canvas) return 0;
            p.closeShapeTextEditor?.(true); // typed words first: its text field would write over the change
            p.saveState?.(true); // an edit still waiting is its own undo step
            let replaced = 0;
            for (const { text, shape, top } of texts()) {
                if (locked(top)) continue;
                const at = findMatches(text.text, query, o);
                if (!at.length) continue;
                applyListChange(text, replaceEdits(at, query, by));
                text.initDimensions();
                text.setCoords();
                if (shape) p.fitTextShape?.(shape);
                else if (isTable(top)) layoutTable(top);
                top.set('dirty', true);
                replaced += at.length;
            }
            if (!replaced) return 0;
            p.canvas.requestRenderAll();
            p.saveState?.(true);
            p.persist?.();
            return replaced;
        },
    };
};
