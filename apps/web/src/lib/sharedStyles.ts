/**
 * Shared styles (Figma's styles, InDesign's swatches and paragraph styles): a named colour or text look of the project.
 * Objects remember the style they use (`styleLinks`, CUSTOM_PROPS); changing a style changes every object that still looks
 * like it, on every page. One changed by hand since keeps its own look. Pure.
 */
export const TEXT_STYLE_KEYS = [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'underline',
    'linethrough',
    'lineHeight',
    'charSpacing',
    'textAlign',
] as const;
export type TextStyleProps = Partial<
    Record<(typeof TEXT_STYLE_KEYS)[number], string | number | boolean>
>;

export type SharedStyle =
    | { id: string; name: string; kind: 'color'; value: string }
    | { id: string; name: string; kind: 'text'; value: TextStyleProps };

/** What of an object follows a style. */
export type StyleSlot = 'fill' | 'stroke' | 'text';
export type StyleLinks = Partial<Record<StyleSlot, string>>;

export const MAX_STYLES = 200;

const isValue = (v: unknown) => ['string', 'number', 'boolean'].includes(typeof v);

const textProps = (v: unknown): TextStyleProps =>
    Object.fromEntries(
        TEXT_STYLE_KEYS.flatMap((k) => {
            const value = (v as Record<string, unknown> | null)?.[k];
            return isValue(value) ? [[k, value]] : [];
        }),
    );

/** Styles as read from a project file: anything that is not one is left out. */
export function parseSharedStyles(input: unknown): SharedStyle[] {
    if (!Array.isArray(input)) return [];
    return input.slice(0, MAX_STYLES).flatMap((raw): SharedStyle[] => {
        const s = raw as Partial<SharedStyle> | null;
        if (!s || typeof s.id !== 'string' || typeof s.name !== 'string') return [];
        if (s.kind === 'color' && typeof s.value === 'string')
            return [{ id: s.id, name: s.name, kind: 'color', value: s.value }];
        if (s.kind === 'text')
            return [{ id: s.id, name: s.name, kind: 'text', value: textProps(s.value) }];
        return [];
    });
}

export const readTextStyle = (text: object): TextStyleProps => textProps(text);

type Styled = Record<string, unknown> & { styleLinks?: StyleLinks; objects?: unknown[] };

const sameColor = (a: unknown, b: unknown) =>
    typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

/** The props to set on an object (live or saved) so it follows `next`; null when it does not use the style any more. */
export function followStyle(
    o: object,
    links: StyleLinks | undefined,
    before: SharedStyle,
    next: SharedStyle,
): Record<string, unknown> | null {
    const props = o as Styled;
    const set: Record<string, unknown> = {};
    if (before.kind === 'color' && next.kind === 'color') {
        for (const slot of ['fill', 'stroke'] as const)
            if (links?.[slot] === next.id && sameColor(props[slot], before.value))
                set[slot] = next.value;
    } else if (before.kind === 'text' && next.kind === 'text' && links?.text === next.id) {
        for (const k of TEXT_STYLE_KEYS)
            if (next.value[k] !== undefined && props[k] === before.value[k]) set[k] = next.value[k];
    }
    return Object.keys(set).length ? set : null;
}

/** A saved page's JSON with the style changed; the same object when nothing on it uses the style. */
export function restyleJson<T>(json: T, before: SharedStyle, next: SharedStyle): T {
    if (!json || typeof json !== 'object') return json;
    const node = json as Styled;
    const set = followStyle(node, node.styleLinks, before, next);
    let objects = node.objects;
    if (Array.isArray(objects)) {
        const changed = objects.map((o) => restyleJson(o, before, next));
        if (changed.some((o, i) => o !== objects![i])) objects = changed;
    }
    return set || objects !== node.objects ? ({ ...node, ...set, objects } as T) : json;
}
