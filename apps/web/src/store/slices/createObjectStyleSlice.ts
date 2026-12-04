import { ActiveSelection, type Canvas, type FabricObject } from 'fabric';
import {
    applyStyle,
    readStyle,
    similarKey,
    type ObjectStyle,
    type SimilarBy,
} from '@/lib/objectStyle';
import { isLockedTarget } from '@/lib/canvas/arrange';
import type { SliceCreator } from '../types';

/** Copy / paste style and "select similar" (2026-12-03); the rules are in lib/objectStyle. */
export interface ObjectStyleSlice {
    /** The last copied look (this session only). */
    copiedStyle: ObjectStyle | null;
    /** Keeps the look of the (bottom) selected object. */
    copyObjectStyle: () => boolean;
    /** Gives every selected, unlocked object that look: one undo step. */
    pasteObjectStyle: () => boolean;
    /** Selects every object on the page like the selected one; the number selected (0 = nothing to compare). */
    selectSimilar: (by: SimilarBy) => number;
}

type Peers = {
    canvas?: Canvas | null;
    fitTextShape?: (shape: FabricObject) => void;
    updateFromFabric?: (obj?: FabricObject) => void;
    saveState?: (immediate?: boolean) => void;
    persist?: () => void;
};

export const createObjectStyleSlice: SliceCreator<ObjectStyleSlice> = (set, get) => {
    const peers = () => get() as unknown as Peers;
    return {
        copiedStyle: null,

        copyObjectStyle: () => {
            const source = peers().canvas?.getActiveObjects()[0];
            if (!source) return false;
            set({ copiedStyle: readStyle(source) }, false, 'objectStyle/copy');
            return true;
        },

        pasteObjectStyle: () => {
            const { canvas, fitTextShape, updateFromFabric, saveState, persist } = peers();
            const style = get().copiedStyle;
            const targets = canvas?.getActiveObjects().filter((o) => !isLockedTarget(o)) ?? [];
            if (!canvas || !style || !targets.length) return false;
            saveState?.(true); // an edit still waiting is its own undo step
            for (const o of targets) {
                applyStyle(o, style);
                if ((o as FabricObject & { isTextShape?: boolean }).isTextShape) fitTextShape?.(o);
            }
            canvas.requestRenderAll();
            updateFromFabric?.(canvas.getActiveObject());
            saveState?.(true);
            persist?.();
            return true;
        },

        selectSimilar: (by) => {
            const { canvas } = peers();
            const first = canvas?.getActiveObjects()[0];
            const key = first && similarKey(first, by);
            if (!canvas || !key) return 0;
            const like = canvas
                .getObjects()
                .filter(
                    (o) =>
                        o.visible &&
                        o.selectable &&
                        !o.excludeFromExport &&
                        !isLockedTarget(o) &&
                        similarKey(o, by) === key,
                );
            if (!like.length) return 0;
            canvas.discardActiveObject();
            canvas.setActiveObject(
                like.length === 1 ? like[0]! : new ActiveSelection(like, { canvas }),
            );
            canvas.requestRenderAll();
            return like.length;
        },
    };
};
