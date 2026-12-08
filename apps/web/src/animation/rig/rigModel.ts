import { Point, Rect, util, type FabricObject, type TMat2D } from 'fabric';
import { getAnimId, readProps, sampleTrack, usedProps, type Track, type Tracks } from '../engine';
import { unmirrored } from '../sampling';

/**
 * Cut-out rigs of board objects (ROADMAP F4 item 9d). A bone is a board object with a `rig` (saved custom prop):
 * `parent` = the `animId` of the bone it hangs from (the id tracks use), `pivot` = its joint in its own object
 * space (px from its centre, before scale and rotation), `pinned` = IK leaves it alone, `bind` = its parent's
 * rest matrix when it was bound (what its own rest and keys are relative to).
 *
 * Posing (forward kinematics, `applyRigAt`): a child moves with its parent's motion since binding
 * (`D = W_parent(t) · bind⁻¹`), turned / scaled / skewed by its own track, its pivot on the moved joint: in-betweens
 * swing on arcs and joints never come apart. A child's own left / top do not move it (the joint does). Editing a
 * parent never rewrites its children's keys: they follow through `bind`. Shown posed, a child keeps its rest in
 * `__rigRest` (runtime) and `__animRest` (written by saves), so files and undo hold the rest pose (BUG-011).
 */

export interface Rig {
    parent?: string;
    pivot: [number, number];
    pinned?: boolean;
    bind?: TMat2D;
}

export const TRANSFORM_KEYS = [
    'left',
    'top',
    'angle',
    'scaleX',
    'scaleY',
    'skewX',
    'skewY',
] as const;
export type TransformKey = (typeof TRANSFORM_KEYS)[number];
export type TransformProps = Record<TransformKey, number>;

type Obj = FabricObject & {
    rig?: unknown;
    __animRest?: Record<string, unknown>;
    __rigRest?: TransformProps;
};

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The object's rig, or null (anything malformed is no rig). */
export function rigOf(o: object): Rig | null {
    const r = (o as Obj).rig as Partial<Rig> | undefined;
    if (!r || typeof r !== 'object' || !Array.isArray(r.pivot)) return null;
    const [x, y] = r.pivot;
    if (!finite(x) || !finite(y)) return null;
    const bind =
        Array.isArray(r.bind) && r.bind.length === 6 && r.bind.every(finite) ? r.bind : null;
    return {
        pivot: [x, y],
        ...(typeof r.parent === 'string' && r.parent ? { parent: r.parent } : {}),
        ...(r.pinned === true ? { pinned: true } : {}),
        ...(bind ? { bind: [...bind] as TMat2D } : {}),
    };
}

/** True when the object hangs from another (cheap: no parsing, for the per-frame check). */
export const hangs = (o: object) => {
    const r = (o as Obj).rig as { parent?: unknown } | undefined;
    return !!r && typeof r.parent === 'string';
};

/** The bone's id: its `animId` (tracks and poses use the same one). */
export const objectIdOf = (o: object) => getAnimId(o as FabricObject) || undefined;

/* ══════════════════════════════ The bone tree ══════════════════════════════ */

export interface BoneIndex {
    /** bone id → top-level object */
    byId: Map<string, FabricObject>;
    /** bone id → ids of the bones hanging from it */
    children: Map<string, string[]>;
    /** bones with a parent on the board, parents first */
    order: string[];
}

export function boneIndex(objects: FabricObject[]): BoneIndex {
    const byId = new Map<string, FabricObject>();
    for (const o of objects) {
        const id = objectIdOf(o);
        if (id) byId.set(id, o);
    }
    const children = new Map<string, string[]>();
    for (const [id, o] of byId) {
        const parent = rigOf(o)?.parent;
        if (!parent || !byId.has(parent) || parent === id) continue;
        const list = children.get(parent);
        if (list) list.push(id);
        else children.set(parent, [id]);
    }
    // parents first: walk down from the bones with no rigged parent (a loop is never reached, so never posed)
    const order: string[] = [];
    const walk = (id: string, seen: Set<string>) => {
        for (const kid of children.get(id) ?? []) {
            if (seen.has(kid)) continue;
            seen.add(kid);
            order.push(kid);
            walk(kid, seen);
        }
    };
    for (const id of byId.keys()) {
        const parent = rigOf(byId.get(id)!)?.parent;
        if (!parent || !byId.has(parent)) walk(id, new Set([id]));
    }
    return { byId, children, order };
}

/** Every bone under `id`, parents first. */
export function descendantsOf(idx: BoneIndex, id: string): string[] {
    const out: string[] = [];
    const seen = new Set([id]);
    const walk = (at: string) => {
        for (const kid of idx.children.get(at) ?? []) {
            if (seen.has(kid)) continue;
            seen.add(kid);
            out.push(kid);
            walk(kid);
        }
    };
    walk(id);
    return out;
}

/** Ancestors of `id`, nearest first. */
export function ancestorsOf(idx: BoneIndex, id: string): string[] {
    const out: string[] = [];
    const seen = new Set([id]);
    for (let p = rigOf(idx.byId.get(id) ?? {})?.parent; p && idx.byId.has(p) && !seen.has(p);) {
        out.push(p);
        seen.add(p);
        p = rigOf(idx.byId.get(p)!)?.parent;
    }
    return out;
}

/** True when hanging `child` from `parent` would close a loop. */
export const wouldLoop = (idx: BoneIndex, child: string, parent: string) =>
    child === parent || ancestorsOf(idx, parent).includes(child);

/* ══════════════════════════════ Matrices ══════════════════════════════ */

const ghosts = new WeakMap<object, Rect>();
/** A stand-in with the object's box, origin and flips: matrices of other props without touching the object. */
function ghostOf(obj: FabricObject): Rect {
    let g = ghosts.get(obj);
    if (!g) {
        g = new Rect();
        ghosts.set(obj, g);
    }
    g.set({
        width: obj.width,
        height: obj.height,
        strokeWidth: obj.strokeWidth,
        strokeUniform: obj.strokeUniform,
        originX: obj.originX,
        originY: obj.originY,
        flipX: obj.flipX,
        flipY: obj.flipY,
    });
    return g;
}

export const pickTransform = (p: Partial<Record<string, unknown>>, base: TransformProps) => {
    const out = { ...base };
    for (const k of TRANSFORM_KEYS) if (finite(p[k])) out[k] = p[k];
    return out;
};

/** The object's matrix with these transform props (its own box, origin and flips). */
export function matrixAt(obj: FabricObject, p: TransformProps): TMat2D {
    const g = ghostOf(obj);
    g.set(p);
    return g.calcTransformMatrix();
}

/** Puts the object where the matrix says (flips kept as they are; a skewY becomes skewX + scale). */
export function setWorld(obj: FabricObject, m: TMat2D) {
    const f: TMat2D = [obj.flipX ? -1 : 1, 0, 0, obj.flipY ? -1 : 1, 0, 0];
    const d = util.qrDecompose(util.multiplyTransformMatrices(m, f));
    obj.set({ angle: d.angle, scaleX: d.scaleX, scaleY: d.scaleY, skewX: d.skewX, skewY: 0 });
    obj.setPositionByOrigin(new Point(d.translateX, d.translateY), 'center', 'center');
}

/** Transform props the object would have with this matrix. */
export function propsAt(obj: FabricObject, m: TMat2D): TransformProps {
    const g = ghostOf(obj);
    setWorld(g, m);
    return readTransform(g);
}

export const readTransform = (o: FabricObject): TransformProps =>
    pickTransform(readProps(o), {} as TransformProps);

// called lazily: a test that mocks 'fabric' can still import the module
export const mul = (a: TMat2D, b: TMat2D) => util.multiplyTransformMatrices(a, b);
export const inv = (m: TMat2D) => util.invertTransform(m);
export const apply = (m: TMat2D, [x, y]: [number, number]): [number, number] => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
];
const linear = (m: TMat2D): TMat2D => [m[0], m[1], m[2], m[3], 0, 0];
export const near = (a: TMat2D, b: TMat2D) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
export const IDENTITY: TMat2D = [1, 0, 0, 1, 0, 0];
/** A turn of `deg` degrees (clockwise on screen) about the point `at`. */
export function turnAbout([x, y]: [number, number], deg: number): TMat2D {
    const r = (deg * Math.PI) / 180;
    const [c, s] = [Math.cos(r), Math.sin(r)];
    return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
}
/** The rotation of a matrix, degrees. */
export const angleOf = (m: TMat2D) => (Math.atan2(m[1], m[0]) * 180) / Math.PI;

/* ══════════════════════════════ Rest and posing ══════════════════════════════ */

/** The transform props a track animates (none when muted or keyless). */
export function animatedKeys(track: Track | undefined): Set<string> {
    if (!track || track.muted || !track.keyframes.length) return new Set();
    return new Set<string>(
        usedProps(track).filter((k) => (TRANSFORM_KEYS as readonly string[]).includes(k)),
    );
}

/**
 * The bone's rest transform: what its track animates from the track's rest; the rest from what it keeps while
 * shown posed (`__rigRest`), else from what it shows.
 */
export function restOfBone(obj: FabricObject, track?: Track): TransformProps {
    const out = readTransform(obj);
    const stash = (obj as Obj).__rigRest;
    const keyed = animatedKeys(track);
    for (const k of TRANSFORM_KEYS) {
        const fromTrack = keyed.has(k) ? track!.rest[k] : undefined;
        if (finite(fromTrack)) out[k] = fromTrack;
        else if (stash && finite(stash[k])) out[k] = stash[k];
    }
    return out;
}

/** The bone's own pose at t (relative to its bind): its rest with its track's sampled transform. */
export function frameAt(rest: TransformProps, track: Track | undefined, t: number): TransformProps {
    if (!track || track.muted || !track.keyframes.length) return rest;
    return pickTransform(unmirrored(sampleTrack(track, t)), rest);
}

const trackOf = (tracks: Tracks, o: FabricObject) => {
    const id = objectIdOf(o);
    return id ? tracks[id] : undefined;
};

/** The parent's rest matrix the child is bound to (a rig with no `bind`: the parent's rest now). */
export const bindOf = (child: FabricObject, parent: FabricObject, tracks: Tracks): TMat2D =>
    rigOf(child)?.bind ?? matrixAt(parent, restOfBone(parent, trackOf(tracks, parent)));

/** How the parent has moved since the child was bound. */
export const motionOf = (parent: FabricObject, bind: TMat2D) =>
    mul(parent.calcTransformMatrix(), inv(bind));

/** The world matrix of a child bone: the parent's motion on its own rotation / scale / skew, its pivot on the joint. */
export function childWorld(
    child: FabricObject,
    pivot: [number, number],
    rest: TransformProps,
    frame: TransformProps,
    motion: TMat2D,
): TMat2D {
    const joint = apply(motion, apply(matrixAt(child, rest), pivot));
    const lin = mul(linear(motion), linear(matrixAt(child, frame)));
    const p = apply(lin, pivot);
    return [lin[0], lin[1], lin[2], lin[3], joint[0] - p[0], joint[1] - p[1]];
}

/** Takes the rig's rest stash off a bone (it is shown at rest, or no longer hangs from anything). */
export function dropRigRest(obj: FabricObject, keyed: boolean) {
    const o = obj as Obj;
    delete o.__rigRest;
    if (!o.__animRest) return;
    if (!keyed) delete o.__animRest;
}

/**
 * Poses every child bone at time t from its parent (parents first; `applyTimelineAt` runs it after the tracks).
 * A bone inside a group or selection is left as it is. Back at rest, the rest values go back exactly.
 */
export function applyRigAt(
    objects: FabricObject[],
    tracks: Tracks,
    t: number,
    updateCoords = true,
) {
    if (!objects.some(hangs)) return;
    const idx = boneIndex(objects);
    for (const id of idx.order) {
        const o = idx.byId.get(id) as Obj;
        const rig = rigOf(o)!;
        const p = idx.byId.get(rig.parent!)!;
        if (o.group || p.group) continue;
        const track = tracks[id];
        const rest = restOfBone(o, track);
        const frame = frameAt(rest, track, t);
        const world = childWorld(o, rig.pivot, rest, frame, motionOf(p, bindOf(o, p, tracks)));
        const keyed = !!track && !track.muted && track.keyframes.length > 0;
        if (near(world, matrixAt(o, rest))) {
            o.set(rest);
            dropRigRest(o, keyed);
        } else {
            o.__rigRest = rest;
            // the tracks just wrote the rest of what they animate; the rig adds the rest of the transform
            o.__animRest = { ...(keyed ? o.__animRest : {}), ...rest };
            setWorld(o, world);
        }
        if (updateCoords) o.setCoords();
    }
}

/** Where every hanging bone is at time t, by id, without touching the board (onion-skin ghosts). */
export function rigWorldsAt(
    objects: FabricObject[],
    tracks: Tracks,
    t: number,
): Map<string, TMat2D> {
    const out = new Map<string, TMat2D>();
    if (!objects.some(hangs)) return out;
    const idx = boneIndex(objects);
    for (const id of idx.order) {
        const o = idx.byId.get(id)!;
        const rig = rigOf(o)!;
        const p = idx.byId.get(rig.parent!)!;
        if (o.group || p.group) continue;
        const pTrack = tracks[rig.parent!];
        const pWorld =
            out.get(rig.parent!) ?? matrixAt(p, frameAt(restOfBone(p, pTrack), pTrack, t));
        const track = tracks[id];
        const rest = restOfBone(o, track);
        const motion = mul(pWorld, inv(bindOf(o, p, tracks)));
        out.set(id, childWorld(o, rig.pivot, rest, frameAt(rest, track, t), motion));
    }
    return out;
}

/**
 * The bone's own transform (what its track or rest holds) for the way it is shown now: the inverse of
 * `childWorld`, its pivot on the joint as it was bound. A bone with no parent: its own props.
 */
export function frameOf(obj: FabricObject, parent?: FabricObject, bind?: TMat2D): TransformProps {
    if (!parent || !bind) return readTransform(obj);
    return propsAt(obj, mul(inv(motionOf(parent, bind)), obj.calcTransformMatrix()));
}

/**
 * Re-binds a bone that its track does not move to its parent's rest now, keeping where it is shown: its new
 * rest and bind (after the parent's rest was edited, or when it is first hung). Null when its track animates
 * its transform (its keys are relative to the old bind, which it keeps).
 */
export function rebound(
    child: FabricObject,
    parent: FabricObject,
    tracks: Tracks,
    rest: TransformProps,
    oldBind: TMat2D,
): { rest: TransformProps; bind: TMat2D } | null {
    if (animatedKeys(trackOf(tracks, child)).size) return null;
    const bind = matrixAt(parent, restOfBone(parent, trackOf(tracks, parent)));
    return { rest: propsAt(child, mul(mul(bind, inv(oldBind)), matrixAt(child, rest))), bind };
}
