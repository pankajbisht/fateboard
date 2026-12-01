import { Textbox, type Canvas, type FabricObject } from 'fabric';
import { verticalLayout } from '@/lib/text/verticalText';

/**
 * Vertical text (manga kit v2, 2026-12-01). A vertical text box keeps what was typed in `verticalSource` and shows
 * `verticalLayout(source)` (`verticalText`, both in CUSTOM_PROPS). Typing in it (double-click) shows the source
 * horizontally while editing; leaving the editor lays it out vertically again.
 */
type VText = Textbox & { verticalText?: boolean; verticalSource?: string };
type Holder = FabricObject & { isTextShape?: boolean; __text?: Textbox };

/** The text boxes of a selection: plain text boxes and the text inside text shapes (balloons). */
function textsOf(objects: FabricObject[]): VText[] {
    const out: VText[] = [];
    for (const o of objects) {
        if (o instanceof Textbox) out.push(o as VText);
        else if ((o as Holder).isTextShape && (o as Holder).__text)
            out.push((o as Holder).__text as VText);
    }
    return out;
}

const show = (t: VText, text: string) => {
    t.set({ text });
    t.initDimensions?.();
    t.setCoords();
    t.dirty = true;
};

/**
 * Turns the selected texts vertical (`on`) or back. `refit` grows a text shape around its text. Resolves to how
 * many changed.
 */
export function applyVerticalText(
    canvas: Canvas,
    on: boolean,
    refit: (shape: FabricObject) => void,
): number {
    let changed = 0;
    for (const t of textsOf(canvas.getActiveObjects())) {
        if (!!t.verticalText === on) continue;
        if (on) {
            t.verticalSource = t.text ?? '';
            t.verticalText = true;
            show(t, verticalLayout(t.verticalSource));
        } else {
            show(t, t.verticalSource ?? t.text ?? '');
            delete t.verticalText;
            delete t.verticalSource;
        }
        const shape = (t as VText & { __group?: FabricObject }).__group;
        if (shape) refit(shape);
        changed += 1;
    }
    if (changed) canvas.requestRenderAll();
    return changed;
}

/** While a vertical text is typed in, it shows its source; afterwards the vertical layout again. */
export function bindVerticalText(canvas: Canvas, refit: (shape: FabricObject) => void): () => void {
    const entered = ({ target }: { target?: FabricObject }) => {
        const t = target as VText | undefined;
        if (!t?.verticalText) return;
        show(t, t.verticalSource ?? '');
        t.selectAll?.();
        canvas.requestRenderAll();
    };
    const exited = ({ target }: { target?: FabricObject }) => {
        const t = target as VText | undefined;
        if (!t?.verticalText) return;
        t.verticalSource = t.text ?? '';
        show(t, verticalLayout(t.verticalSource));
        const shape = (t as VText & { __group?: FabricObject }).__group;
        if (shape) refit(shape);
        canvas.requestRenderAll();
    };
    const offs = [
        canvas.on('text:editing:entered', entered as never),
        canvas.on('text:editing:exited', exited as never),
    ];
    return () => offs.forEach((off) => off());
}
