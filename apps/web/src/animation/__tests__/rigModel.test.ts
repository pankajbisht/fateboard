/**
 * Cut-out rigs (ROADMAP F4 item 9d): the bone tree, forward kinematics on playback, the rest rule (BUG-011),
 * the inverse used to key a posed bone, and carrying the bones under an edited one.
 */
import { Rect, type Canvas, type FabricObject } from 'fabric';
import { describe, expect, it } from 'vitest';
import { applyTracksAt, readProps, type Track, type Tracks } from '../engine';
import {
    ancestorsOf,
    apply,
    applyRigAt,
    bindOf,
    boneIndex,
    descendantsOf,
    frameAt,
    frameOf,
    matrixAt,
    readTransform,
    rebound,
    restOfBone,
    rigOf,
    setWorld,
    wouldLoop,
} from '../rig/rigModel';

type Bone = Rect & {
    animId: string;
    rig?: unknown;
    __animRest?: Record<string, unknown>;
    __rigRest?: unknown;
};
const bone = (id: string, left: number, rig?: object): Bone => {
    const r = new Rect({ left, top: 0, width: 100, height: 20 }) as Bone;
    r.animId = id;
    if (rig) r.rig = rig;
    return r;
};
const track = (o: FabricObject, keys: [number, Record<string, number>][]): Track => ({
    objectId: (o as Bone).animId,
    label: 'bone',
    rest: readProps(o),
    keyframes: keys.map(([time, props], i) => ({ id: `k${i}`, time, props, easing: 'linear' })),
});
const at = (o: FabricObject, p: [number, number]) => apply(o.calcTransformMatrix(), p);
const close = (a: number[], b: number[], digits = 6) =>
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));
const pose = (objs: FabricObject[], tracks: Tracks, t: number) => {
    applyTracksAt({ getObjects: () => objs } as unknown as Canvas, tracks, t);
    applyRigAt(objs, tracks, t);
};

/** An arm along the x axis: upper arm 0–100, forearm 100–200, hand 200–300; each joint at a bone's left end. */
const arm = () => {
    const a = bone('A', 50, { pivot: [-50, 0] });
    const b = bone('B', 150);
    const c = bone('C', 250);
    b.rig = { parent: 'A', pivot: [-50, 0], bind: a.calcTransformMatrix() };
    c.rig = { parent: 'B', pivot: [-50, 0], bind: b.calcTransformMatrix() };
    return { a, b, c, objs: [c, b, a] as FabricObject[] };
};

describe('rig: the bone tree', () => {
    it('reads rigs safely; orders parents first; walks up and down; spots loops', () => {
        expect(rigOf({ rig: { pivot: [1, 2], parent: 'A', pinned: true } })).toEqual({
            pivot: [1, 2],
            parent: 'A',
            pinned: true,
        });
        expect(rigOf({ rig: { pivot: ['x', 2] } })).toBeNull();
        expect(rigOf({})).toBeNull();

        const { objs } = arm();
        const idx = boneIndex(objs);
        expect(idx.order).toEqual(['B', 'C']);
        expect(descendantsOf(idx, 'A')).toEqual(['B', 'C']);
        expect(ancestorsOf(idx, 'C')).toEqual(['B', 'A']);
        expect(wouldLoop(idx, 'A', 'C')).toBe(true);
        expect(wouldLoop(idx, 'C', 'A')).toBe(false);
        expect(wouldLoop(idx, 'A', 'A')).toBe(true);
    });

    it('bones hanging from each other in a loop are never posed', () => {
        const x = bone('X', 0, { parent: 'Y', pivot: [0, 0] });
        const y = bone('Y', 300, { parent: 'X', pivot: [0, 0] });
        expect(boneIndex([x, y]).order).toEqual([]);
        applyRigAt([x, y], {}, 0);
        expect([x.left, y.left]).toEqual([0, 300]);
    });
});

describe('rig: forward kinematics', () => {
    it('children swing with the parent and the joints stay together', () => {
        const { a, b, c, objs } = arm();
        const tracks = {
            A: track(a, [
                [0, { angle: 0 }],
                [1000, { angle: 90 }],
            ]),
        };
        pose(objs, tracks, 1000);
        close(at(b, [-50, 0]), at(a, [50, 0]));
        close(at(c, [-50, 0]), at(b, [50, 0]));
        expect(b.angle).toBeCloseTo(90, 6);
        expect(c.angle).toBeCloseTo(90, 6);
        // half way: on the arc, still joined
        pose(objs, tracks, 500);
        close(at(b, [-50, 0]), at(a, [50, 0]));
        expect(b.angle).toBeCloseTo(45, 6);
    });

    it("a child's own keys turn it on the moved parent; its own left / top do not move it", () => {
        const { a, b, objs } = arm();
        const tracks = {
            A: track(a, [
                [0, { angle: 0 }],
                [1000, { angle: 90 }],
            ]),
            B: track(b, [
                [0, { angle: 0, left: 150 }],
                [1000, { angle: 45, left: 999 }],
            ]),
        };
        pose(objs, tracks, 1000);
        expect(b.angle).toBeCloseTo(135, 6);
        close(at(b, [-50, 0]), at(a, [50, 0]));
    });

    it('a posed bone keeps its rest (BUG-011) and gets it back exactly at rest', () => {
        const { a, b, c, objs } = arm();
        const tracks = {
            A: track(a, [
                [0, { angle: 0 }],
                [1000, { angle: 60 }],
            ]),
            C: track(c, [
                [0, { opacity: 1 }],
                [1000, { opacity: 0 }],
            ]),
        };
        pose(objs, tracks, 800);
        expect(b.__animRest).toMatchObject({ left: 150, top: 0, angle: 0, scaleX: 1 });
        expect(c.__animRest).toMatchObject({ opacity: 1, left: 250 }); // the track's rest and the rig's
        expect(c.__animRest).toMatchObject({ left: 250, angle: 0 });
        expect(restOfBone(b)).toMatchObject({ left: 150, angle: 0 });
        pose(objs, tracks, 0);
        expect([b.left, b.top, b.angle, c.left]).toEqual([150, 0, 0, 250]);
        expect(b.__animRest).toBeUndefined();
        expect(c.__animRest).toEqual({ opacity: 1 });
    });

    it("editing a parent's rest: the bones under it follow through their bind, keys untouched", () => {
        const { a, b, c, objs } = arm();
        const tracks = {
            B: track(b, [
                [0, { angle: 0 }],
                [1000, { angle: 30 }],
            ]),
        };
        a.set({ left: 90, angle: 90 }); // the upper arm moved at rest
        pose(objs, tracks, 0);
        close(at(b, [-50, 0]), at(a, [50, 0]));
        close(at(c, [-50, 0]), at(b, [50, 0]));
        expect(b.angle).toBeCloseTo(90, 6);
        expect(tracks.B.keyframes[1].props.angle).toBe(30);
        expect(restOfBone(c)).toMatchObject({ left: 250, angle: 0 }); // shown posed, its rest kept
    });

    it('a bone in a group or selection is left as it is', () => {
        const { a, b, objs } = arm();
        (b as unknown as { group: object }).group = {};
        pose(
            objs,
            {
                A: track(a, [
                    [0, { angle: 0 }],
                    [1000, { angle: 90 }],
                ]),
            },
            1000,
        );
        expect([b.left, b.angle]).toEqual([150, 0]);
    });
});

describe('rig: keying and carrying', () => {
    it('frameOf reads a posed bone back relative to its bind, pivot on the bound joint', () => {
        const { a, b, objs } = arm();
        const tracks = {
            A: track(a, [
                [0, { angle: 0 }],
                [1000, { angle: 80 }],
            ]),
            B: track(b, [
                [0, { angle: 0, scaleX: 1 }],
                [1000, { angle: 40, scaleX: 2 }],
            ]),
        };
        pose(objs, tracks, 500);
        const f = frameOf(b, a, bindOf(b, a, tracks));
        const want = frameAt(restOfBone(b, tracks.B), tracks.B, 500);
        expect(f.angle).toBeCloseTo(want.angle, 6);
        expect(f.scaleX).toBeCloseTo(want.scaleX, 6);
        close(apply(matrixAt(b, f), [-50, 0]), [100, 0]);
        expect(frameOf(a)).toEqual(readTransform(a));
    });

    it("rebound: a plain bone takes its parent's rest as its bind and stays where it is shown", () => {
        const { a, b, c, objs } = arm();
        a.set({ left: 80, top: 30, angle: 45 });
        pose(objs, {}, 0);
        const shown = b.calcTransformMatrix();
        const next = rebound(b, a, {}, restOfBone(b), bindOf(b, a, {}))!;
        close(next.bind, a.calcTransformMatrix());
        b.rig = { ...(b.rig as object), bind: next.bind };
        delete b.__rigRest;
        b.set(next.rest);
        pose(objs, {}, 0);
        close(b.calcTransformMatrix(), shown);
        expect(b.__rigRest).toBeUndefined(); // shown at rest again
        close(at(c, [-50, 0]), at(b, [50, 0]));
        // a bone its track turns keeps its bind (its keys are relative to it)
        const keyed = {
            B: track(b, [
                [0, { angle: 0 }],
                [1000, { angle: 9 }],
            ]),
        };
        expect(rebound(b, a, keyed, restOfBone(b), bindOf(b, a, keyed))).toBeNull();
    });

    it('setWorld puts an object on a matrix and keeps its flips', () => {
        const r = new Rect({ width: 40, height: 10, flipX: true });
        const m = matrixAt(r, {
            left: 30,
            top: 40,
            angle: 25,
            scaleX: 2,
            scaleY: 1.5,
            skewX: 0,
            skewY: 0,
        });
        r.set({ left: 0, top: 0, angle: 0 });
        setWorld(r, m);
        close(r.calcTransformMatrix(), m);
        expect(r.flipX).toBe(true);
    });
});
