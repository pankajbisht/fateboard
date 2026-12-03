import type { Canvas, FabricObject, FabricText } from 'fabric';
import {
    MAX_STYLES,
    followStyle,
    parseSharedStyles,
    readTextStyle,
    restyleJson,
    type SharedStyle,
    type StyleLinks,
    type StyleSlot,
} from '@/lib/sharedStyles';
import { collectPaintTargets } from './colorSystemFixes';
import { textTargets } from '@/lib/textTargets';
import type { SliceCreator } from '../types';
import type { ToastOptions } from './createDialogSlice';

/** Colour and text styles of the project (2026-12-03), saved in the project file; rules in lib/sharedStyles. */
export interface SharedStylesSlice {
    sharedStyles: SharedStyle[];
    /** A colour from the selection's fill; null when it has no plain colour. */
    addColorStyle: (name?: string) => string | null;
    /** The look of the selected text; null without one. */
    addTextStyle: (name?: string) => string | null;
    /** Gives the selection this style; a colour goes on the fill, or on the stroke when asked. */
    applySharedStyle: (id: string, slot?: 'fill' | 'stroke') => boolean;
    /** Changes the style and everything that uses it, on every page. */
    changeSharedStyle: (id: string, value: SharedStyle['value']) => boolean;
    /** The same, with the look of the selected object. */
    changeStyleFromSelection: (id: string) => boolean;
    renameSharedStyle: (id: string, name: string) => void;
    /** Objects keep their look; a toast offers Undo. */
    removeSharedStyle: (id: string) => boolean;
    /** The project's styles when one is opened (undefined = a file without any). */
    loadSharedStyles: (input: unknown) => void;
}

type Linked = FabricObject & { styleLinks?: StyleLinks; _locked?: boolean };
type PageRec = { id: string; canvasJSON?: unknown };
type Peers = {
    canvas?: Canvas | null;
    pages?: PageRec[];
    currentPageId?: string | null;
    updateText?: (props: Record<string, unknown>) => void;
    fitTextShape?: (shape: FabricObject) => void;
    saveState?: (immediate?: boolean) => void;
    persist?: () => void;
    showToast?: (o: ToastOptions) => void;
};

const link = (o: FabricObject, slot: StyleSlot, id: string) => {
    (o as Linked).styleLinks = { ...(o as Linked).styleLinks, [slot]: id };
};
const flat = (objects: readonly FabricObject[]): FabricObject[] =>
    objects.flatMap((o) => [
        o,
        ...flat((o as FabricObject & { _objects?: FabricObject[] })._objects ?? []),
    ]);

export const createSharedStylesSlice: SliceCreator<SharedStylesSlice> = (set, get) => {
    const peers = () => get() as unknown as Peers;
    const picked = () =>
        (peers().canvas?.getActiveObjects() ?? []).filter((o) => !(o as Linked)._locked);
    const write = (sharedStyles: SharedStyle[], action: string) => {
        set({ sharedStyles }, false, `sharedStyles/${action}`);
        peers().persist?.();
    };
    const add = (style: SharedStyle) => {
        if (get().sharedStyles.length >= MAX_STYLES) return null;
        write([...get().sharedStyles, style], 'add');
        return style.id;
    };
    const nextName = (kind: SharedStyle['kind']) => {
        const word = kind === 'color' ? 'Color' : 'Text';
        const names = new Set(get().sharedStyles.map((s) => s.name));
        let n = 1;
        while (names.has(`${word} ${n}`)) n++;
        return `${word} ${n}`;
    };
    const find = (id: string) => get().sharedStyles.find((s) => s.id === id);

    const colorOfSelection = () => {
        const fill = (collectPaintTargets(picked(), 'fill')[0] as FabricObject | undefined)?.fill;
        return typeof fill === 'string' && fill && fill !== 'transparent' ? fill : null;
    };
    const textOfSelection = () =>
        (textTargets(picked())[0]?.text as FabricText | undefined) ?? null;

    /** The live page: parts of groups too. Text that changed size is measured and its shape fitted again. */
    const restyleBoard = (before: SharedStyle, next: SharedStyle) => {
        const { canvas, fitTextShape } = peers();
        for (const o of flat(canvas?.getObjects() ?? [])) {
            const props = followStyle(o, (o as Linked).styleLinks, before, next);
            if (!props) continue;
            o.set({ ...props, dirty: true });
            if (next.kind === 'text') {
                (o as FabricText).initDimensions();
                const shape = o.group as (FabricObject & { isTextShape?: boolean }) | undefined;
                if (shape?.isTextShape) fitTextShape?.(shape);
            }
            o.setCoords();
        }
        canvas?.requestRenderAll();
    };

    return {
        sharedStyles: [],

        addColorStyle: (name) => {
            const value = colorOfSelection();
            if (!value) return null;
            const id = add({
                id: crypto.randomUUID(),
                name: name?.trim() || nextName('color'),
                kind: 'color',
                value,
            });
            if (id) get().applySharedStyle(id);
            return id;
        },

        addTextStyle: (name) => {
            const text = textOfSelection();
            if (!text) return null;
            const id = add({
                id: crypto.randomUUID(),
                name: name?.trim() || nextName('text'),
                kind: 'text',
                value: readTextStyle(text),
            });
            if (id) get().applySharedStyle(id);
            return id;
        },

        applySharedStyle: (id, slot = 'fill') => {
            const { canvas, updateText, saveState, persist } = peers();
            const style = find(id);
            if (!canvas || !style) return false;
            if (style.kind === 'text') {
                const texts = textTargets(picked()).map((t) => t.text as FabricObject);
                if (!texts.length) return false;
                saveState?.(true); // an edit still waiting is its own undo step
                texts.forEach((t) => link(t, 'text', id));
                updateText?.({ ...style.value });
            } else {
                const parts = collectPaintTargets(picked(), slot) as FabricObject[];
                if (!parts.length) return false;
                saveState?.(true);
                for (const o of parts) {
                    o.set({ [slot]: style.value, dirty: true });
                    if (slot === 'stroke' && !o.strokeWidth) o.set({ strokeWidth: 1 });
                    link(o, slot, id);
                }
                canvas.requestRenderAll();
            }
            saveState?.(true);
            persist?.();
            return true;
        },

        changeSharedStyle: (id, value) => {
            const before = find(id);
            if (!before) return false;
            const next = { ...before, value } as SharedStyle;
            const { pages = [], currentPageId, saveState } = peers();
            saveState?.(true);
            restyleBoard(before, next);
            const restyled = pages.map((p) => {
                const canvasJSON =
                    p.id === currentPageId ? p.canvasJSON : restyleJson(p.canvasJSON, before, next);
                return canvasJSON === p.canvasJSON ? p : { ...p, canvasJSON };
            });
            set(
                {
                    sharedStyles: get().sharedStyles.map((s) => (s.id === id ? next : s)),
                    ...(restyled.some((p, i) => p !== pages[i]) ? { pages: restyled } : {}),
                } as Partial<SharedStylesSlice>,
                false,
                'sharedStyles/change',
            );
            saveState?.(true);
            peers().persist?.();
            return true;
        },

        changeStyleFromSelection: (id) => {
            const style = find(id);
            const text = style?.kind === 'text' ? textOfSelection() : null;
            const value =
                style?.kind === 'color' ? colorOfSelection() : text && readTextStyle(text);
            if (!value || !get().changeSharedStyle(id, value)) return false;
            return get().applySharedStyle(id); // the object it was read from follows it too
        },

        renameSharedStyle: (id, name) => {
            const clean = name.trim().slice(0, 80);
            if (!clean) return;
            write(
                get().sharedStyles.map((s) => (s.id === id ? { ...s, name: clean } : s)),
                'rename',
            );
        },

        removeSharedStyle: (id) => {
            const before = get().sharedStyles;
            const style = find(id);
            if (!style) return false;
            write(
                before.filter((s) => s.id !== id),
                'remove',
            );
            peers().showToast?.({
                message: `Removed the style "${style.name}". Objects keep their look.`,
                actionLabel: 'Undo',
                onAction: () =>
                    write([...get().sharedStyles.filter((s) => s.id !== id), style], 'restore'),
            });
            return true;
        },

        loadSharedStyles: (input) =>
            set({ sharedStyles: parseSharedStyles(input) }, false, 'sharedStyles/load'),
    };
};
