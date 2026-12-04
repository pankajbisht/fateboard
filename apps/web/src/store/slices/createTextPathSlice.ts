import { IText, type Canvas, type FabricObject } from 'fabric';
import { outlineOnPage, textAlong, type TextPathSide } from '@/lib/canvas/textOnPath';
import type { SliceCreator } from '../types';

/** Text on a path (2026-12-03): the rules are in lib/canvas/textOnPath. Every action is one undo step. */
export interface TextPathSlice {
    /** The selection is one text and one shape or path; the text then runs along a copy of the outline. */
    putTextOnPath: () => boolean;
    /** Side and start (px along the path) of the selected path text. */
    setTextPath: (
        change: { side?: TextPathSide; start?: number },
        opts?: { history?: boolean },
    ) => boolean;
    /** Back to a straight line of text. */
    takeTextOffPath: () => boolean;
}

type Peers = {
    canvas?: Canvas | null;
    saveState?: (immediate?: boolean) => void;
    persist?: () => void;
    updateFromFabric?: (o?: FabricObject) => void;
};

/** The selected text that runs along a path. */
export const pathTextOf = (o: FabricObject | null | undefined): IText | null =>
    o instanceof IText && o.path ? o : null;

/** One text and one other object, whatever was picked first. */
export function textAndShape(objects: readonly FabricObject[]): [IText, FabricObject] | null {
    if (objects.length !== 2) return null;
    const text = objects.find((o) => o instanceof IText && !o.path);
    const shape = objects.find((o) => o !== text);
    return text && shape && !(shape instanceof IText) ? [text as IText, shape] : null;
}

export const createTextPathSlice: SliceCreator<TextPathSlice> = (_set, get) => {
    const peers = () => get() as unknown as Peers;
    const done = (canvas: Canvas, object: FabricObject) => {
        canvas.requestRenderAll();
        peers().updateFromFabric?.(object);
        peers().saveState?.(true);
        peers().persist?.();
        return true;
    };

    return {
        putTextOnPath: () => {
            const { canvas, saveState } = peers();
            const pair = textAndShape(canvas?.getActiveObjects() ?? []);
            if (!canvas || !pair) return false;
            saveState?.(true); // an edit still waiting is its own undo step
            canvas.discardActiveObject(); // page coordinates, not the selection's
            const [text, shape] = pair;
            const outline = outlineOnPage(shape);
            const made = outline && textAlong(text, outline);
            if (!made) return false;
            canvas.insertAt(canvas.getObjects().indexOf(text), made);
            canvas.remove(text);
            canvas.setActiveObject(made);
            return done(canvas, made);
        },

        setTextPath: ({ side, start }, { history = true } = {}) => {
            const { canvas } = peers();
            const text = pathTextOf(canvas?.getActiveObject());
            if (!canvas || !text) return false;
            text.set({
                ...(side ? { pathSide: side } : {}),
                ...(start === undefined ? {} : { pathStartOffset: start }),
            });
            text.initDimensions();
            text.set('dirty', true);
            if (history) return done(canvas, text);
            canvas.requestRenderAll();
            return true;
        },

        takeTextOffPath: () => {
            const { canvas, saveState } = peers();
            const text = pathTextOf(canvas?.getActiveObject());
            if (!canvas || !text) return false;
            saveState?.(true);
            const middle = text.getCenterPoint();
            text.set({ path: undefined, pathSide: 'left', pathStartOffset: 0 });
            text.initDimensions();
            text.setPositionByOrigin(middle, 'center', 'center');
            text.setCoords();
            return done(canvas, text);
        },
    };
};
