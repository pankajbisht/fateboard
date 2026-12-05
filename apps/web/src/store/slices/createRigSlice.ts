import type { Canvas, FabricObject } from 'fabric';
import { defineCanvasProp } from '@/lib/canvas/canvasProp';
import {
    ensureAnimId,
    isTextObject,
    labelOf,
    readProps,
    uid,
    type Track,
    type Tracks,
} from '@/animation/engine';
import { putKey } from '@/animation/keyPoses';
import { bindRigCopies } from '@/animation/rig/rigCopies';
import { bindRigInteraction } from '@/animation/rig/rigInteract';
import {
    animatedKeys,
    apply,
    bindOf,
    boneIndex,
    dropRigRest,
    frameOf,
    rebound,
    restOfBone,
    rigOf,
    wouldLoop,
    type BoneIndex,
    type Rig,
} from '@/animation/rig/rigModel';
import { mirrorTurns, newPoseId, normalizePoses, type RigPose } from '@/animation/rig/poses';
import type { SliceCreator } from '../types';

/**
 * Cut-out rigs of board objects (ROADMAP F4 item 9d; model in animation/rig). A bone is an object with a saved
 * `rig`: the bone it hangs from, its joint (pivot), a pin. Playback poses hanging bones from their parents
 * (`applyTimelineAt`); dragging bones on the board is bound here (`bindRigInteraction`) whenever a canvas is
 * set; copies of bones get their own ids (`bindRigCopies`). Rig edits are canvas edits (one canvas undo step); poses applied are keys (one keyframe undo step). The
 * pose library is saved on the page (`canvas.rigPoses`).
 */
export interface RigSlice {
    rigPoses: RigPose[];
    /** Bone lines and joints over the board. */
    showBones: boolean;
    setShowBones: (on: boolean) => void;
    /** Bumped on every rig edit (the panel and the bone overlay re-read the board). */
    rigVersion: number;
    /** Hangs the selected object from the bone `parentId` (an `animId`), or unhooks it (null). False: refused. */
    hangBone: (parentId: string | null) => boolean;
    /** The selected bone's joint, in its own space (px from its centre); null: the edge nearest its parent. */
    setBonePivot: (pivot: [number, number] | null) => void;
    /** A pinned bone stays where it is when IK bends the chain it is in. */
    setBonePinned: (pinned: boolean) => void;
    /** Saves how far every bone is turned from rest, shown now. Null when the page has no bones. */
    saveRigPose: (name?: string) => RigPose | null;
    /** Keys the pose's turns at the playhead (mirrored: left and right bones swapped, turns reversed). */
    applyRigPose: (id: string, mirror?: boolean) => number;
    renameRigPose: (id: string, name: string) => void;
    deleteRigPose: (id: string) => void;
}

type RigCanvas = Canvas & { rigPoses?: RigPose[] };
type Bone = FabricObject & { rig?: Rig; __rigRest?: unknown };
interface Peers {
    canvas?: RigCanvas | null;
    tracks: Tracks;
    autoKey: boolean;
    isPlaying: boolean;
    currentTime: number;
    beginEdit: (coalesceKey?: string) => void;
    seek: (ms: number) => void;
    saveState?: (immediate?: boolean) => void;
    _isRestoring?: boolean;
    isPageSwitching?: boolean;
}

const EASING = 'easeInOutQuad' as const;
const isSelection = (o: FabricObject) =>
    o.type === 'activeselection' || o.type === 'activeSelection';
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** The edge midpoint of `o` (its own space) nearest the centre of the bone it hangs from. */
export function defaultPivot(o: FabricObject, parent: FabricObject): [number, number] {
    const [w, h] = [(o.width ?? 0) / 2, (o.height ?? 0) / 2];
    const c = parent.getCenterPoint();
    const m = o.calcTransformMatrix();
    const edges: [number, number][] = [
        [-w, 0],
        [w, 0],
        [0, -h],
        [0, h],
    ];
    const d = (p: [number, number]) => {
        const [x, y] = apply(m, p);
        return Math.hypot(x - c.x, y - c.y);
    };
    return edges.reduce((a, b) => (d(b) < d(a) ? b : a));
}

/** The bones of a board: objects that hang from another or have one hanging from them. */
export function bonesOf(idx: BoneIndex): string[] {
    return [...idx.byId.keys()].filter((id) => rigOf(idx.byId.get(id)!) || idx.children.has(id));
}

export const createRigSlice: SliceCreator<RigSlice> = (set, get, store) => {
    const peers = () => get() as Peers;

    let bound: RigCanvas | null = null;
    let release: (() => void) | null = null;
    const bind = (canvas: RigCanvas) => {
        const prop = defineCanvasProp(canvas, 'rigPoses', normalizePoses, (rigPoses) =>
            set({ rigPoses }, false, 'rig/poses'),
        );
        const offCleared = canvas.on('canvas:cleared', () => prop.reset());
        const offDrag = bindRigInteraction(canvas, {
            tracks: () => peers().tracks,
            autoKey: () => peers().autoKey,
            playing: () => peers().isPlaying,
            time: () => peers().currentTime,
            writeTracks: (tracks, autoKey) => {
                if (autoKey) peers().beginEdit('autokey');
                set({ tracks } as never, false, 'rig/drag');
            },
            repose: () => {
                peers().seek(peers().currentTime);
                set({ rigVersion: get().rigVersion + 1 }, false, 'rig/posed');
            },
        });
        const offCopies = bindRigCopies(
            canvas,
            () => !!(peers()._isRestoring || peers().isPageSwitching),
        );
        return () => {
            offCleared();
            offDrag();
            offCopies();
            prop.release();
        };
    };
    store?.subscribe?.((s: Peers) => {
        const canvas = s.canvas ?? null;
        if (canvas === bound) return;
        release?.();
        bound = canvas; // before `bind`: it sets the store, which comes back here
        release = canvas ? bind(canvas) : null;
    });

    /** The selected single object on the board, or null. */
    const selected = (): Bone | null => {
        const o = peers().canvas?.getActiveObject() as Bone | undefined;
        return o && !isSelection(o) && !o.group ? o : null;
    };
    /** One canvas undo step around a rig edit, then the playhead shown again. */
    const edit = (fn: (c: RigCanvas) => boolean) => {
        const { canvas, saveState } = peers();
        if (!canvas) return false;
        saveState?.(true); // an edit still waiting is its own undo step
        if (!fn(canvas)) return false;
        peers().seek(peers().currentTime);
        canvas.requestRenderAll();
        set({ rigVersion: get().rigVersion + 1 }, false, 'rig/edit');
        saveState?.(true);
        return true;
    };
    const setRig = (o: Bone, rig: Rig | undefined) =>
        o.set('rig' as keyof FabricObject, (rig ? { ...rig } : undefined) as never);
    const writePoses = (next: RigPose[]) => {
        const { canvas, saveState } = peers();
        if (!canvas) return;
        saveState?.(true);
        canvas.rigPoses = next;
        saveState?.(true);
    };
    const trackFor = (o: FabricObject, tracks: Tracks, id: string): Track =>
        tracks[id] ?? {
            objectId: id,
            label: labelOf(o),
            rest: { ...readProps(o), ...restOfBone(o) },
            keyframes: [],
            ...(isTextObject(o) ? { fullText: (o as unknown as { text: string }).text } : {}),
        };

    return {
        rigPoses: [],
        showBones: true,
        setShowBones: (on) => set({ showBones: on }, false, 'rig/showBones'),
        rigVersion: 0,

        hangBone: (parentId) => {
            const o = selected();
            if (!o) return false;
            return edit((c) => {
                const { tracks } = peers();
                const id = ensureAnimId(o);
                const rig = rigOf(o);
                const keyed = animatedKeys(tracks[id]).size > 0;
                if (parentId === null) {
                    if (!rig?.parent) return false;
                    // unhooked: a plain bone stays where it shows; a keyed one goes back to its own rest
                    if (keyed) o.set(restOfBone(o, tracks[id]));
                    dropRigRest(o, keyed);
                    setRig(o, { pivot: rig.pivot, ...(rig.pinned ? { pinned: true } : {}) });
                    return true;
                }
                const idx = boneIndex(c.getObjects());
                const parent = idx.byId.get(parentId);
                if (!parent || parent === o || wouldLoop(idx, id, parentId)) return false;
                const pivot = rig?.parent === parentId ? rig.pivot : defaultPivot(o, parent);
                const rest = restOfBone(o, tracks[id]);
                // bound where it shows now; a plain bone is re-bound to the parent's rest straight away
                const now = parent.calcTransformMatrix();
                const next = rebound(o, parent, tracks, rest, now);
                setRig(o, {
                    pivot,
                    parent: parentId,
                    ...(rig?.pinned ? { pinned: true } : {}),
                    bind: next?.bind ?? now,
                });
                if (next) o.set(next.rest);
                dropRigRest(o, keyed);
                return true;
            });
        },

        setBonePivot: (pivot) => {
            const o = selected();
            if (!o) return;
            edit((c) => {
                ensureAnimId(o);
                const rig = rigOf(o);
                const parent = rig?.parent
                    ? boneIndex(c.getObjects()).byId.get(rig.parent)
                    : undefined;
                const at =
                    pivot ?? (parent ? defaultPivot(o, parent) : ([0, 0] as [number, number]));
                setRig(o, { ...(rig ?? {}), pivot: [at[0], at[1]] });
                return true;
            });
        },

        setBonePinned: (pinned) => {
            const o = selected();
            if (!o) return;
            edit(() => {
                ensureAnimId(o);
                const { pinned: _was, ...rig } = rigOf(o) ?? { pivot: [0, 0] as [number, number] };
                setRig(o, pinned ? { ...rig, pinned: true } : rig);
                return true;
            });
        },

        saveRigPose: (name) => {
            const { canvas, tracks } = peers();
            if (!canvas) return null;
            const idx = boneIndex(canvas.getObjects());
            const turns: Record<string, number> = {};
            for (const id of bonesOf(idx)) {
                const o = idx.byId.get(id)!;
                const p = rigOf(o)?.parent ? idx.byId.get(rigOf(o)!.parent!) : undefined;
                const shown = frameOf(o, p, p ? bindOf(o, p, tracks) : undefined).angle;
                turns[id] = Math.round(wrap(shown - restOfBone(o, tracks[id]).angle) * 100) / 100;
            }
            if (!Object.keys(turns).length) return null;
            const poses = get().rigPoses;
            const pose = {
                id: newPoseId(),
                name: name?.trim() || `Pose ${poses.length + 1}`,
                turns,
            };
            writePoses([...poses, pose]);
            return pose;
        },

        applyRigPose: (poseId, mirror = false) => {
            const { canvas, currentTime } = peers();
            const pose = get().rigPoses.find((p) => p.id === poseId);
            if (!canvas || !pose) return 0;
            const idx = boneIndex(canvas.getObjects());
            const ids = new Map<string, string>();
            for (const [id, o] of idx.byId) ids.set(labelOf(o), id);
            const turns = mirror
                ? mirrorTurns(
                      pose.turns,
                      (id) => (idx.byId.has(id) ? labelOf(idx.byId.get(id)!) : undefined),
                      (n) => ids.get(n),
                  )
                : pose.turns;
            const time = Math.round(currentTime);
            const tracks = { ...peers().tracks };
            let n = 0;
            for (const [id, turn] of Object.entries(turns) as [string, number][]) {
                const o = idx.byId.get(id);
                if (!o) continue;
                const rest = restOfBone(o, tracks[id]);
                let tr = trackFor(o, tracks, id);
                if (!tr.keyframes.length && time > 0)
                    tr = putKey(tr, {
                        id: uid(),
                        time: 0,
                        props: { angle: rest.angle },
                        easing: EASING,
                    });
                const old = tr.keyframes.find((k) => Math.abs(k.time - time) < 1);
                tracks[id] = putKey(tr, {
                    ...(old ?? { easing: EASING }),
                    id: uid(),
                    time,
                    props: { ...old?.props, angle: rest.angle + turn },
                });
                n++;
            }
            if (!n) return 0;
            peers().beginEdit();
            set({ tracks } as never, false, 'rig/applyPose');
            peers().seek(time);
            return n;
        },

        renameRigPose: (id, name) => {
            const clean = name.trim().slice(0, 80);
            if (!clean) return;
            writePoses(get().rigPoses.map((p) => (p.id === id ? { ...p, name: clean } : p)));
        },

        deleteRigPose: (id) => writePoses(get().rigPoses.filter((p) => p.id !== id)),
    };
};
