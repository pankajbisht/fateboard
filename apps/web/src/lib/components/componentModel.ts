/**
 * Components (Figma's main components, Illustrator's symbols with overrides): a named object of the project, saved as
 * Fabric JSON, and its copies on any page. A copy has `componentId`; every part inside has `componentPart`, the id that
 * says which part of the component it is (both in CUSTOM_PROPS). There is no list of overrides: what a copy has that the
 * component did not have was changed by hand, and stays when the component changes (as with shared styles). Pure.
 */
export type Json = Record<string, unknown>;
export interface ComponentDef {
    id: string;
    name: string;
    json: Json;
}

export const MAX_COMPONENTS = 200;

/** What a copy may change on any part. The place and size of parts belong to the component. */
const OWN_LOOK = [
    ...['fill', 'stroke', 'strokeWidth', 'strokeDashArray', 'opacity', 'visible', 'shadow'],
    ...['paintStack', 'layerBlur', 'backgroundColor', 'globalCompositeOperation', 'styleLinks'],
    ...['text', 'styles', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'underline'],
    ...['linethrough', 'overline', 'textAlign', 'lineHeight', 'charSpacing', 'direction'],
    ...['filters', 'filterState', 'autoLayout'],
];
/** Another picture comes with its own measures. */
const PICTURE = ['src', 'width', 'height', 'scaleX', 'scaleY', 'cropX', 'cropY'];
/** The copy as a whole: where it is and who it is, never the component's. */
const OWN_PLACE = [
    ...['left', 'top', 'originX', 'originY', 'angle', 'flipX', 'flipY', 'id', 'name', 'layerId'],
    ...['_locked', 'locked', 'selectable', 'evented', 'lockMovementX', 'lockMovementY'],
    ...['lockScalingX', 'lockScalingY', 'lockRotation', 'componentId', 'componentPart', 'linkId'],
    ...['animId', 'layerMask'],
];
const OWN_SIZE = ['scaleX', 'scaleY', 'skewX', 'skewY'];

const partsOf = (o: Json): Json[] => (Array.isArray(o.objects) ? (o.objects as Json[]) : []);
const partId = (o: Json) => (typeof o.componentPart === 'string' ? o.componentPart : null);
const same = (a: unknown, b: unknown) =>
    a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const pick = (o: Json, keys: readonly string[]): Json =>
    Object.fromEntries(keys.flatMap((k) => (o[k] === undefined ? [] : [[k, o[k]]])));
/** The props of `mine` that are not what the component had. */
const changed = (before: Json, mine: Json, keys: readonly string[]): Json =>
    pick(
        mine,
        keys.filter((k) => !same(mine[k], before[k])),
    );

function look(before: Json, mine: Json): Json {
    const picture = mine.src !== undefined && !same(mine.src, before.src);
    return { ...changed(before, mine, OWN_LOOK), ...(picture ? pick(mine, PICTURE) : {}) };
}

function mergeParts(before: Json, next: Json, mine: Json): Json {
    if (!partsOf(next).length) return {};
    const was = new Map(partsOf(before).map((p) => [partId(p), p]));
    const has = new Map(partsOf(mine).map((p) => [partId(p), p]));
    const coming = new Set(partsOf(next).map(partId));
    const kept = partsOf(next).flatMap((part) => {
        const [b, m] = [was.get(partId(part)), has.get(partId(part))];
        if (b && !m) return []; // taken out of this copy
        return b && m ? [{ ...part, ...look(b, m), ...mergeParts(b, part, m) }] : [part];
    });
    const added = partsOf(mine).filter((p) => !was.has(partId(p)) && !coming.has(partId(p)));
    return { objects: [...kept, ...added] };
}

/** A copy after its component changed from `before` to `next`: the new look, plus what was changed on it by hand. */
export const mergeInstance = (before: Json, next: Json, mine: Json): Json => ({
    ...next,
    ...look(before, mine),
    ...changed(before, mine, OWN_SIZE),
    ...pick(mine, OWN_PLACE),
    ...mergeParts(before, next, mine),
});

/** A copy without any change of its own, where `mine` is. */
export const plainInstance = (def: Json, mine: Json): Json => ({
    ...def,
    ...pick(mine, OWN_PLACE),
});

/** The component an object's JSON stands for: no place, no identity. A copy of itself inside becomes plain parts. */
export function definitionOf(json: Json, id: string): Json {
    const clean = (o: Json, root: boolean): Json => {
        const out = { ...o };
        delete out.animId;
        if (root) for (const k of OWN_PLACE) delete out[k];
        else if (out.componentId === id) delete out.componentId;
        if (partsOf(o).length) out.objects = partsOf(o).map((p) => clean(p, false));
        return out;
    };
    return { ...clean(JSON.parse(JSON.stringify(json)) as Json, true), left: 0, top: 0 };
}

/** Changes every copy of `id` in an object or a page (also copies inside groups); the same object when there is none. */
export function mapInstances(node: Json, id: string, change: (mine: Json) => Json): Json {
    if (node.componentId === id) return change(node);
    const parts = partsOf(node);
    const next = parts.map((p) => mapInstances(p, id, change));
    return next.some((p, i) => p !== parts[i]) ? { ...node, objects: next } : node;
}

export const countInstances = (node: Json, id: string): number =>
    (node.componentId === id ? 1 : 0) +
    partsOf(node).reduce((sum, p) => sum + countInstances(p, id), 0);

type Live = { componentPart?: string; _objects?: Live[] };
/** Gives every part inside a live object its part id; siblings never share one (a duplicated part is a new part). */
export function tagParts(o: object): void {
    const seen = new Set<string>();
    for (const part of (o as Live)._objects ?? []) {
        if (!part.componentPart || seen.has(part.componentPart))
            part.componentPart = crypto.randomUUID();
        seen.add(part.componentPart);
        tagParts(part);
    }
}

/** Components as read from a project file: anything that is not one is left out. */
export function parseComponents(input: unknown): ComponentDef[] {
    if (!Array.isArray(input)) return [];
    return input.slice(0, MAX_COMPONENTS).flatMap((raw): ComponentDef[] => {
        const c = raw as Partial<ComponentDef> | null;
        const ok =
            typeof c?.id === 'string' &&
            typeof c.name === 'string' &&
            typeof c.json?.type === 'string';
        return ok ? [{ id: c.id!, name: c.name!, json: c.json! }] : [];
    });
}
