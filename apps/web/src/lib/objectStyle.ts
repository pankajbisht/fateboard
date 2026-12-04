/**
 * Copy / paste style and "select similar": the look of an object without its place, size or content. Groups and text
 * shapes are painted through their parts (`collectPaintTargets`), like the palette does.
 */
import * as fabric from 'fabric';
import { collectPaintTargets } from '@/store/slices/colorSystemFixes';
import { shapeText } from './textTargets';

type Obj = fabric.FabricObject;
type Props = Record<string, unknown>;

const PAINT = [
    'fill',
    'stroke',
    'strokeWidth',
    'strokeDashArray',
    'strokeLineCap',
    'strokeLineJoin',
    'strokeUniform',
    'paintFirst',
    'paintStack',
] as const;
/** On the whole object, also when its parts hold the paint. */
const WHOLE = ['opacity', 'shadow', 'globalCompositeOperation', 'layerBlur'] as const;
const TYPE = [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'underline',
    'linethrough',
    'textAlign',
    'lineHeight',
    'charSpacing',
] as const;

export interface ObjectStyle {
    paint: Props;
    whole: Props;
    /** null = the object has no text */
    type: Props | null;
}

/** A paint of its own: two objects must never share one gradient or shadow instance. */
function copyOf(value: unknown): unknown {
    if (value instanceof fabric.Gradient) return new fabric.Gradient(value.toObject());
    if (value instanceof fabric.Shadow) return new fabric.Shadow(value.toObject());
    return Array.isArray(value) ? [...value] : value; // a pattern is an image: shared on purpose
}

const pick = (o: Obj, keys: readonly string[]): Props =>
    Object.fromEntries(keys.map((k) => [k, copyOf((o as unknown as Props)[k] ?? null)]));
const put = (o: Obj, props: Props) =>
    o.set(Object.fromEntries(Object.entries(props).map(([k, v]) => [k, copyOf(v)])));

const textOf = (o: Obj): fabric.FabricText | null =>
    o instanceof fabric.FabricText ? o : ((shapeText(o) as fabric.FabricText | null) ?? null);
const partsOf = (o: Obj) => collectPaintTargets([o], 'fill') as Obj[];

export function readStyle(o: Obj): ObjectStyle {
    const text = textOf(o);
    const type = text && pick(text, text === o ? TYPE : [...TYPE, 'fill']);
    return { paint: pick(partsOf(o)[0] ?? o, PAINT), whole: pick(o, WHOLE), type };
}

export function applyStyle(o: Obj, style: ObjectStyle): void {
    partsOf(o).forEach((part) => put(part, style.paint));
    put(o, style.whole);
    const text = textOf(o);
    if (text && style.type) {
        // the words of a shape have their own colour; a plain text got its colour from `paint`
        const { fill, ...type } = style.type;
        put(text, text === o || fill === undefined ? type : { ...type, fill });
        text.initDimensions();
    }
    o.set('dirty', true);
    o.setCoords();
}

export type SimilarBy = 'fill' | 'stroke' | 'font' | 'type';

/** What two objects share to count as similar; null = `o` has no such thing. */
export function similarKey(o: Obj, by: SimilarBy): string | null {
    if (by === 'type') {
        const { shapeId: _id, customType } = o as Obj & { shapeId?: string; customType?: string };
        return `${o.type}/${customType ?? ''}`;
    }
    if (by === 'font') {
        const text = textOf(o);
        return text && `${text.fontFamily}/${text.fontSize}/${text.fontWeight}`;
    }
    const value = (partsOf(o)[0] ?? o)[by];
    if (!value) return null;
    if (typeof value === 'string') return value.toLowerCase();
    return JSON.stringify(value, (k, v: unknown) => (k === 'id' ? undefined : v)); // Fabric numbers every gradient
}
