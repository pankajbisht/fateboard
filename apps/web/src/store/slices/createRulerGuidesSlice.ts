import type { Canvas } from 'fabric';
import { defineCanvasProp } from '@/lib/canvas/canvasProp';
import {
    changeGuide,
    normalizeRulerGuides,
    type GuideAxis,
    type RulerGuides,
} from '@/lib/document/rulerGuides';
import type { SliceCreator } from '../types';

/**
 * Ruler guides of the open page (2026-12-03): the store mirrors `canvas.rulerGuides` (lib/document/rulerGuides). Drawn
 * and dragged by `organisms/board/ui/RulerGuides`; the notebook slice snaps to them.
 */
export interface RulerGuidesSlice {
    rulerGuides: RulerGuides;
    /** Adds (`index` null), moves or removes (`to` null) one guide: one undo step. */
    changeRulerGuide: (axis: GuideAxis, index: number | null, to: number | null) => void;
    clearRulerGuides: () => void;
    /** The guide being dragged; `to` null = over the ruler, where a drop removes it. */
    rulerGuideDrag: { axis: GuideAxis; index: number | null; to: number | null } | null;
    /** `index` null: a new guide, from a ruler. */
    startRulerGuideDrag: (axis: GuideAxis, index: number | null) => void;
    moveRulerGuideDrag: (to: number | null) => void;
    endRulerGuideDrag: (keep?: boolean) => void;
}

type GuideCanvas = Canvas & { rulerGuides?: RulerGuides };
type Peers = {
    canvas?: GuideCanvas | null;
    saveState?: (immediate?: boolean) => void;
};

export const createRulerGuidesSlice: SliceCreator<RulerGuidesSlice> = (set, get, store) => {
    const peers = () => get() as unknown as Peers;

    let bound: GuideCanvas | null = null;
    let release: (() => void) | null = null;
    const bind = (canvas: GuideCanvas) => {
        const prop = defineCanvasProp(canvas, 'rulerGuides', normalizeRulerGuides, (rulerGuides) =>
            set({ rulerGuides }, false, 'rulerGuides/page'),
        );
        const off = canvas.on('canvas:cleared', () => prop.reset());
        return () => {
            off();
            prop.release();
        };
    };
    store?.subscribe?.((s: Peers) => {
        const canvas = s.canvas ?? null;
        if (canvas === bound) return;
        release?.();
        bound = canvas; // before `bind`: it sets the store, which comes back here
        release = canvas ? bind(canvas) : null;
    });

    const write = (next: RulerGuides) => {
        const { canvas, saveState } = peers();
        if (!canvas) return;
        saveState?.(true); // an edit still waiting is its own undo step
        canvas.rulerGuides = next;
        saveState?.(true);
    };

    return {
        rulerGuides: normalizeRulerGuides(null),
        changeRulerGuide: (axis, index, to) =>
            write(changeGuide(get().rulerGuides, axis, index, to)),
        clearRulerGuides: () => write(normalizeRulerGuides(null)),

        rulerGuideDrag: null,
        startRulerGuideDrag: (axis, index) => {
            const to = index === null ? null : (get().rulerGuides[axis][index] ?? null);
            set({ rulerGuideDrag: { axis, index, to } }, false, 'rulerGuides/dragStart');
        },
        moveRulerGuideDrag: (to) => {
            const drag = get().rulerGuideDrag;
            if (drag && drag.to !== to)
                set({ rulerGuideDrag: { ...drag, to } }, false, 'rulerGuides/drag');
        },
        endRulerGuideDrag: (keep = true) => {
            const drag = get().rulerGuideDrag;
            if (!drag) return;
            set({ rulerGuideDrag: null }, false, 'rulerGuides/dragEnd');
            const was = drag.index === null ? null : get().rulerGuides[drag.axis][drag.index];
            if (keep && drag.to !== was) get().changeRulerGuide(drag.axis, drag.index, drag.to);
        },
    };
};
