/** Text along the outline of a shape or drawn path (Illustrator's Type on a Path), on Fabric's own path text. */
import { IText, Path, util, type FabricObject, type TSimplePathData } from 'fabric';
import { CUSTOM_PROPS } from '@/lib/serialization';
import { extractGeometry } from '@/store/slices/nodeEditor/pathModel';

/** `left` = over the line as it runs (outside a circle), `right` = under it, reading the other way. */
export type TextPathSide = 'left' | 'right';

const MIN_FONT = 4;

/** The outline of an object in page coordinates; null when it has none (text, a picture, a group). */
export function outlineOnPage(o: FabricObject): Path | null {
    const shape = extractGeometry(o);
    if (!shape) return null;
    const data = util.transformPath(
        shape.commands as TSimplePathData,
        o.calcTransformMatrix(),
        shape.offset as never,
    );
    return new Path(data, { visible: false, strokeWidth: 0 });
}

const lengthOf = (path: Path) => util.getPathSegmentsInfo(path.path).at(-1)?.length ?? 0;

/** The same words and look along `outline`, made smaller when they are longer than it. */
export function textAlong(text: IText, outline: Path): IText | null {
    const room = lengthOf(outline);
    if (!room) return null;
    const {
        type: _type,
        width: _w,
        height: _h,
        styles: _s,
        ...look
    } = text.toObject([...CUSTOM_PROPS] as never[]) as unknown as Record<string, unknown>;
    const middle = outline.getCenterPoint();
    const scale = Math.max(text.scaleX, 0.01);
    const made = new IText(text.text.replace(/\s*\n\s*/g, ' '), {
        ...look,
        angle: 0,
        scaleX: 1,
        scaleY: 1,
        skewX: 0,
        skewY: 0,
        fontSize: text.fontSize * scale,
        originX: 'center',
        originY: 'center',
    } as object);
    const wide = made.calcTextWidth();
    if (wide > room) made.set({ fontSize: Math.max(MIN_FONT, (made.fontSize * room) / wide) });
    made.set({ path: outline, pathAlign: 'baseline', textAlign: 'left' });
    made.setPositionByOrigin(middle, 'center', 'center');
    made.setCoords();
    return made;
}
