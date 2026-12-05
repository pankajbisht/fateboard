import type { Canvas, FabricObject, TMat2D, Transform } from 'fabric';
import { isTextObject, labelOf, readProps, uid, type Track, type Tracks } from '../engine';
import { putKey } from '../keyPoses';
import { aimOne, solveTwoBone } from './ik';
import {
    angleOf,
    animatedKeys,
    apply,
    bindOf,
    boneIndex,
    descendantsOf,
    frameOf,
    inv,
    mul,
    objectIdOf,
    rebound,
    restOfBone,
    rigOf,
    setWorld,
    TRANSFORM_KEYS,
    turnAbout,
    IDENTITY,
    type BoneIndex,
    type TransformProps,
} from './rigModel';

/**
 * Posing a cut-out rig on the board (ROADMAP F4 item 9d). While a bone is dragged: the bones under it follow,
 * a bone turns about its joint, and with auto-key on, dragging a hanging bone bends its parent and grandparent
 * to reach (two-bone IK; a pinned bone stays, leaving a one-bone aim). On release (after auto-key and the rest
 * refresh have run): auto-key on keys every bone the drag turned, in its bind's frame; off, the bone's rest is
 * where it was left and the plain bones under it are re-bound so they stay attached.
 */
export interface RigHost {
    tracks: () => Tracks;
    autoKey: () => boolean;
    playing: () => boolean;
    time: () => number;
    /** Keyframe edits of one drag: one undo step (auto-key: joins the auto-key step of the same drag). */
    writeTracks: (tracks: Tracks, autoKey: boolean) => void;
    /** Shows the timeline at the playhead again (every bone posed). */
    repose: () => void;
}

interface Session {
    target: FabricObject;
    id: string;
    action: string;
    idx: BoneIndex;
    /** world matrix and rest of every bone the drag can move, at its start */
    start: Map<string, TMat2D>;
    rest: Map<string, TransformProps>;
    tracks: Tracks;
    /** IK bones, the top first */
    chain: string[];
}

const EASING = 'easeInOutQuad' as const;
type Obj = FabricObject & { __rigRest?: TransformProps; __animRest?: Record<string, unknown> };
const isSelection = (o: FabricObject) =>
    o.type === 'activeselection' || o.type === 'activeSelection';

const pivotOf = (o: FabricObject): [number, number] => rigOf(o)?.pivot ?? [0, 0];
const parentOf = (idx: BoneIndex, o: FabricObject) => {
    const p = rigOf(o)?.parent;
    return p ? idx.byId.get(p) : undefined;
};

function begin(canvas: Canvas, host: RigHost, transform: Transform): Session | null {
    const target = transform.target;
    if (!target || isSelection(target) || target.group) return null;
    const id = objectIdOf(target);
    if (!id) return null;
    const objs = canvas.getObjects();
    if (!rigOf(target) && !objs.some((o) => rigOf(o)?.parent === id)) return null;
    const idx = boneIndex(objs);
    const chain: string[] = [];
    const rig = rigOf(target);
    if (host.autoKey() && transform.action === 'drag' && rig?.parent && idx.byId.has(rig.parent)) {
        const parent = idx.byId.get(rig.parent)!;
        if (!rigOf(parent)?.pinned) {
            chain.push(rig.parent);
            const grand = rigOf(parent)?.parent;
            const g = grand ? idx.byId.get(grand) : undefined;
            if (g && grand && !rigOf(g)?.pinned) chain.unshift(grand);
        }
    }
    const tracks = host.tracks();
    const top = chain[0] ?? id;
    const start = new Map<string, TMat2D>();
    const rest = new Map<string, TransformProps>();
    for (const b of [top, ...descendantsOf(idx, top)]) {
        const o = idx.byId.get(b)!;
        start.set(b, o.calcTransformMatrix());
        rest.set(b, restOfBone(o, tracks[b]));
    }
    return { target, id, action: transform.action ?? '', idx, start, rest, tracks, chain };
}

/** Puts `id` on its parent's motion since the drag began (with an extra turn about its joint), then its bones. */
function place(s: Session, id: string, motion: TMat2D, turns: Map<string, number>) {
    const o = s.idx.byId.get(id)!;
    let world = mul(motion, s.start.get(id)!);
    let own = motion;
    const turn = turns.get(id);
    if (turn !== undefined) {
        const extra = turnAbout(apply(world, pivotOf(o)), turn - angleOf(motion));
        world = mul(extra, world);
        own = mul(extra, motion);
    }
    if (id !== s.id || turn !== undefined || s.chain.length) setWorld(o, world);
    o.setCoords();
    for (const kid of s.idx.children.get(id) ?? []) if (s.start.has(kid)) place(s, kid, own, turns);
}

/** Two-bone (or one-bone) IK: the dragged bone's joint is the goal. */
function reach(s: Session) {
    const joint = (id: string) => apply(s.start.get(id)!, pivotOf(s.idx.byId.get(id)!));
    const goal = apply(s.target.calcTransformMatrix(), pivotOf(s.target));
    const end = joint(s.id);
    const deg = (r: number) => (r * 180) / Math.PI;
    const turns = new Map<string, number>();
    if (s.chain.length === 2) {
        const [g, p] = s.chain;
        const sol = solveTwoBone(joint(g), joint(p), end, goal);
        turns.set(g, deg(sol.root));
        turns.set(p, deg(sol.mid));
    } else {
        turns.set(s.chain[0], deg(aimOne(joint(s.chain[0]), end, goal)));
    }
    place(s, s.chain[0], IDENTITY, turns);
}

/** Turns the bone about its joint, following the pointer (the object's snap angle still snaps). */
function turnAtJoint(s: Session, transform: Transform, pointer: { x: number; y: number }) {
    const o = s.target;
    const m0 = s.start.get(s.id)!;
    const [jx, jy] = apply(m0, pivotOf(o));
    const from = Math.atan2(transform.ey - jy, transform.ex - jx);
    const to = Math.atan2(pointer.y - jy, pointer.x - jx);
    const a0 = angleOf(m0);
    let angle = a0 + ((to - from) * 180) / Math.PI;
    const snap = o.snapAngle;
    if (snap && snap > 0) {
        const near = Math.round(angle / snap) * snap;
        if (Math.abs(angle - near) < (o.snapThreshold || snap)) angle = near;
    }
    setWorld(o, mul(turnAbout([jx, jy], angle - a0), m0));
}

/** Keeps a hanging bone's joint where it was (scaling it, or dragging it when it cannot reach). */
function keepJoint(s: Session) {
    const pivot = pivotOf(s.target);
    const [x0, y0] = apply(s.start.get(s.id)!, pivot);
    const [x1, y1] = apply(s.target.calcTransformMatrix(), pivot);
    s.target.set({ left: s.target.left + x0 - x1, top: s.target.top + y0 - y1 });
    s.target.setCoords();
}

/** The keys a drag with auto-key on leaves: every bone it turned, in its bind's frame, at the playhead. */
function keyed(s: Session, host: RigHost, tracks: Tracks) {
    const time = Math.round(host.time());
    const ids = rigOf(s.target)?.parent ? [...s.chain, s.id] : s.chain;
    for (const id of ids) {
        const o = s.idx.byId.get(id)!;
        const p = parentOf(s.idx, o);
        const frame = frameOf(o, p, p ? bindOf(o, p, tracks) : undefined);
        const rest = s.rest.get(id) ?? restOfBone(o, tracks[id]);
        const before = s.tracks[id];
        let tr: Track = before?.keyframes.length
            ? before
            : {
                  ...(tracks[id] ?? { objectId: id, label: labelOf(o) }),
                  ...(isTextObject(o) ? { fullText: (o as unknown as { text: string }).text } : {}),
                  rest: { ...readProps(o), ...(tracks[id]?.rest ?? {}), ...rest },
                  keyframes: [],
              };
        if (!tr.keyframes.length && time > 0) {
            const props = id === s.id ? { ...tr.rest } : { ...rest };
            tr = putKey(tr, { id: uid(), time: 0, props, easing: EASING });
        }
        const old = tr.keyframes.find((k) => Math.abs(k.time - time) < 1)?.props;
        const props = id === s.id ? { ...readProps(o), ...frame } : { ...old, ...frame };
        tracks[id] = putKey(tr, { id: uid(), time, props, easing: EASING });
    }
    return ids.length > 0;
}

/** A rest edit: the bone's rest where it was left (what its track animates stays), plain bones re-bound. */
function rested(s: Session, tracks: Tracks) {
    const o = s.target as Obj;
    const p = parentOf(s.idx, o);
    let changed = false;
    if (p) {
        const frame = frameOf(o, p, bindOf(o, p, tracks));
        const was = s.rest.get(s.id) ?? restOfBone(o, tracks[s.id]);
        const animated = animatedKeys(tracks[s.id]);
        const next = { ...was };
        for (const k of TRANSFORM_KEYS) if (!animated.has(k)) next[k] = frame[k];
        o.__rigRest = next;
        if (tracks[s.id]) {
            tracks[s.id] = { ...tracks[s.id], rest: { ...tracks[s.id].rest, ...next } };
            changed = true;
        }
    }
    // the plain bones under it keep their place: re-bound to the moved rests, parents first
    const moved = new Set([s.id]);
    for (const id of descendantsOf(s.idx, s.id)) {
        const kid = s.idx.byId.get(id) as Obj;
        const parent = parentOf(s.idx, kid)!;
        const pid = objectIdOf(parent)!;
        if (!moved.has(pid)) continue;
        const rest = s.rest.get(id) ?? restOfBone(kid, tracks[id]);
        const next = rebound(kid, parent, tracks, rest, bindOf(kid, parent, s.tracks));
        if (!next) continue;
        kid.set('rig' as keyof FabricObject, { ...rigOf(kid), bind: next.bind } as never);
        kid.__rigRest = next.rest;
        kid.set(next.rest);
        if (tracks[id]) {
            tracks[id] = { ...tracks[id], rest: { ...tracks[id].rest, ...next.rest } };
            changed = true;
        }
        moved.add(id);
    }
    return changed;
}

function commit(s: Session, host: RigHost) {
    const tracks = { ...host.tracks() };
    const auto = host.autoKey();
    const changed = auto ? keyed(s, host, tracks) : rested(s, tracks);
    if (changed) host.writeTracks(tracks, auto);
    host.repose();
}

/** Binds rig posing to the canvas; returns the unbind. */
export function bindRigInteraction(canvas: Canvas, host: RigHost): () => void {
    let session: Session | null = null;
    const onBefore = (e: { transform: Transform }) => {
        session = host.playing() ? null : begin(canvas, host, e.transform);
    };
    const onChange = (e: { transform?: Transform; pointer?: { x: number; y: number } }) => {
        const s = session;
        if (!s || e.transform?.target !== s.target) return;
        const rig = rigOf(s.target);
        if (s.action === 'rotate' && rig && e.pointer) turnAtJoint(s, e.transform, e.pointer);
        else if (s.chain.length) return reach(s);
        else if (rig?.parent && (s.action !== 'drag' || host.autoKey())) keepJoint(s);
        const motion = mul(s.target.calcTransformMatrix(), inv(s.start.get(s.id)!));
        place(s, s.id, motion, new Map());
    };
    const onModified = (e: { target?: FabricObject }) => {
        // an edit with no drag (nudged, set in a panel): its rest is still in the rig's stash
        const s =
            session ??
            (e.target
                ? begin(canvas, host, { target: e.target, action: 'modify' } as Transform)
                : null);
        session = null;
        if (!s || e.target !== s.target || host.playing()) return;
        queueMicrotask(() => commit(s, host)); // after auto-key and the rest refresh
    };
    const onUp = () => {
        session = null;
    };
    const offs = [
        canvas.on('before:transform', onBefore),
        canvas.on('object:moving', onChange),
        canvas.on('object:rotating', onChange),
        canvas.on('object:scaling', onChange),
        canvas.on('object:skewing', onChange),
        canvas.on('object:resizing', onChange),
        canvas.on('object:modified', onModified),
        canvas.on('mouse:up', onUp),
    ];
    return () => offs.forEach((off) => off());
}
