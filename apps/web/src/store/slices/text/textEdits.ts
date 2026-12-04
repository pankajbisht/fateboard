/** Store actions that change the selected texts as one undo step (lists, scripts, clear formatting). No store import. */
import type * as fabric from 'fabric';
import { textTargets } from '@/lib/textTargets';
import { isTable, layoutTable } from '@/lib/table/tableGroup';
import type { ListKind } from '@/lib/text/textList';
import { clearTextStyleOn, setTextScriptOn, toggleTextListOn, type TextScript } from './textFormat';

export interface TextEditActions {
    /** Turn the selected text (while typing: its selected lines) into a list, or back. */
    toggleTextList: (kind: ListKind) => void;
    /** Raise / lower the highlighted characters, `null` puts them back. */
    setTextScript: (script: TextScript | null) => void;
    /** Drop bold, italic, lines, highlight and per-character looks (of the highlighted characters, else all). */
    clearTextStyle: () => void;
}

type Peers = {
    canvas?: fabric.Canvas | null;
    closeShapeTextEditor?: (commit?: boolean) => void;
    fitTextShape?: (shape: fabric.FabricObject) => void;
    saveState?: () => void;
};

export function createTextEdits(get: () => Peers) {
    /** A text grew or shrank: its shape or table follows (once, however many of its texts changed). */
    const refitHolders = (found: ReturnType<typeof textTargets>) =>
        new Set(found.map((f) => f.shape)).forEach((shape) => {
            if (!shape) return;
            shape.set('dirty', true);
            if (isTable(shape)) layoutTable(shape);
            else get().fitTextShape?.(shape); // grow / re-wrap the shape around its text
        });

    const edit = (change: (t: fabric.IText) => unknown) => {
        const { canvas } = get();
        if (!canvas) return;
        get().closeShapeTextEditor?.(true); // typed words first: its text field would write over the change
        const changed = textTargets(canvas.getActiveObjects()).filter(
            ({ text }) => change(text) !== false,
        );
        if (!changed.length) return;
        changed.forEach(({ text }) => {
            text.initDimensions();
            text.setCoords();
        });
        refitHolders(changed);
        canvas.requestRenderAll();
        get().saveState?.();
    };

    const actions: TextEditActions = {
        toggleTextList: (kind) => edit((t) => toggleTextListOn(t, kind)),
        setTextScript: (script) => edit((t) => setTextScriptOn(t, script)),
        clearTextStyle: () => edit(clearTextStyleOn),
    };
    return { refitHolders, actions };
}
