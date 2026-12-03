/** Every text on a page, also inside groups, text shapes and tables, in stacking order. */
import type { FabricObject, IText } from 'fabric';
import { shapeText } from '@/lib/textTargets';

export interface PageText {
    text: IText;
    /** The text shape that has to fit it again after a change, or null. */
    shape: FabricObject | null;
    /** What sits on the page (the outermost group). */
    top: FabricObject;
}

type Holder = FabricObject & { _objects?: FabricObject[] };

export function allTexts(objects: readonly FabricObject[], top?: FabricObject): PageText[] {
    return objects.flatMap((o): PageText[] => {
        if (o.excludeFromExport) return [];
        const owner = top ?? o;
        const inner = shapeText(o) as IText | null;
        if (inner) return [{ text: inner, shape: o, top: owner }];
        if (/text/i.test(o.type)) return [{ text: o as IText, shape: null, top: owner }];
        return allTexts((o as Holder)._objects ?? [], owner);
    });
}
