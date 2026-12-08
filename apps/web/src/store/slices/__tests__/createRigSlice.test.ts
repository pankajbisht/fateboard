/**
 * Cut-out rigs on the real store (ROADMAP F4 item 9d): hanging bones, playback, dragging on the board (follow,
 * rest edits, joint turns, IK with auto-key), the pose library and what a save holds (BUG-011).
 */
import * as fabric from 'fabric';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '@store';
import { emptyAnimation, type Track } from '@/animation/engine';
import { apply, rigOf } from '@/animation/rig/rigModel';
import { serializeCanvas } from '@/lib/serialization';

const st = () => useStore.getState();
type Bone = fabric.Rect & { animId?: string; rig?: unknown };
let canvas: fabric.Canvas;
let prev: ReturnType<typeof st>['canvas'];

const rect = (left: number, name: string) => {
    const r = new fabric.Rect({ left, top: 0, width: 100, height: 20 }) as Bone;
    r.set('name' as keyof fabric.Rect, name as never);
    canvas.add(r);
    return r;
};
const joint = (o: fabric.FabricObject) => apply(o.calcTransformMatrix(), rigOf(o)?.pivot ?? [0, 0]);
const end = (o: fabric.FabricObject) => apply(o.calcTransformMatrix(), [50, 0]);
const close = (a: number[], b: number[], digits = 4) =>
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));
const select = (o: fabric.FabricObject) => canvas.setActiveObject(o);
const hang = (child: fabric.FabricObject, parent: Bone) => {
    select(child);
    expect(st().hangBone(parent.animId ?? (st().hangBone(null), ''))).toBe(true);
};
/** Upper arm 0–100, forearm 100–200, hand 200–300, each hanging from the one before at its left end. */
const arm = () => {
    const a = rect(50, 'Upper arm');
    a.set('animId' as keyof fabric.Rect, 'A' as never);
    const b = rect(150, 'Left arm');
    const c = rect(250, 'Right arm');
    hang(b, a);
    hang(c, b as Bone);
    select(a);
    st().setBonePivot([-50, 0]); // the shoulder
    canvas.discardActiveObject();
    return { a, b, c };
};
const key = (id: string, keys: [number, Record<string, number>][]): Track => ({
    objectId: id,
    label: id,
    rest: { left: 0, top: 0, angle: 0, scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, opacity: 1 },
    keyframes: keys.map(([time, props], i) => ({ id: `${id}${i}`, time, props, easing: 'linear' })),
});
/** A drag on the board, as Fabric fires it. */
const drag = async (
    o: fabric.FabricObject,
    action: string,
    move: () => void,
    extra: Partial<fabric.Transform> = {},
    pointer?: { x: number; y: number },
) => {
    const transform = { target: o, action, ex: 0, ey: 0, ...extra } as fabric.Transform;
    canvas.fire('before:transform', { e: {} as never, transform });
    move();
    const ev = action === 'rotate' ? 'object:rotating' : 'object:moving';
    canvas.fire(ev, { e: {} as never, transform, target: o, pointer } as never);
    canvas.fire('object:modified', { target: o } as never);
    canvas.fire('mouse:up', {} as never);
    await Promise.resolve();
};

beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    prev = st().canvas;
    canvas = new fabric.Canvas(document.createElement('canvas'), { renderOnAddRemove: false });
    useStore.setState({ canvas, autoKey: false } as never);
    st().loadAnimationData({ ...emptyAnimation(), duration: 2000 });
});

afterEach(() => {
    canvas.dispose();
    useStore.setState({ canvas: prev, autoKey: false } as never);
    st().loadAnimationData(emptyAnimation());
    vi.unstubAllGlobals();
});

describe('hanging bones', () => {
    it('hangs a part at the edge nearest its parent, bound where it shows; refuses loops; unhooks', () => {
        const { a, b, c } = arm();
        expect(rigOf(b)).toMatchObject({ parent: 'A', pivot: [-50, 0] });
        close(rigOf(b)!.bind!, a.calcTransformMatrix());
        close(joint(b), end(a));
        select(a);
        expect(st().hangBone((c as Bone).animId!)).toBe(false); // a loop
        select(c);
        expect(st().hangBone(null)).toBe(true);
        expect(rigOf(c)).toEqual({ pivot: [-50, 0] });
        expect(st().rigVersion).toBeGreaterThan(0);
    });

    it('the joint can move, reset and be pinned', () => {
        const { b } = arm();
        select(b);
        st().setBonePivot([10, 5]);
        expect(rigOf(b)!.pivot).toEqual([10, 5]);
        st().setBonePivot(null);
        expect(rigOf(b)!.pivot).toEqual([-50, 0]);
        st().setBonePinned(true);
        expect(rigOf(b)!.pinned).toBe(true);
        st().setBonePinned(false);
        expect(rigOf(b)!.pinned).toBeUndefined();
    });

    it('plays: the parts swing with their parent; a save holds the rest pose (BUG-011)', () => {
        const { a, b, c } = arm();
        useStore.setState({
            tracks: {
                A: key('A', [
                    [0, { angle: 0 }],
                    [1000, { angle: 90 }],
                ]),
            },
        } as never);
        st().seek(1000);
        close(joint(b), end(a));
        close(joint(c), end(b));
        const saved = serializeCanvas(canvas).objects as { left: number; angle: number }[];
        expect(saved.map((o) => [o.left, o.angle])).toEqual([
            [50, 0],
            [150, 0],
            [250, 0],
        ]);
        st().seek(0);
        expect([b.left, c.left, b.angle]).toEqual([150, 250, 0]);
    });
});

describe('dragging bones', () => {
    it('auto-key off: the parts follow a moved parent and are re-bound there', async () => {
        const { a, b, c } = arm();
        await drag(a, 'drag', () => a.set({ left: 80, top: 40 }));
        close(joint(b), end(a));
        close(joint(c), end(b));
        expect([b.left, b.top, c.left]).toEqual([180, 40, 280]);
        close(rigOf(b)!.bind!, a.calcTransformMatrix()); // re-bound: shown at rest
        expect((b as unknown as { __rigRest?: unknown }).__rigRest).toBeUndefined();
        expect(Object.keys(st().tracks)).toEqual([]); // nothing keyed
    });

    it('a bone turns about its joint', async () => {
        const { a, b, c } = arm();
        const before = joint(b);
        // grab its far end (300, 0 in scene px) and swing it straight down
        await drag(b, 'rotate', () => b.rotate(45), { ex: 200, ey: 0 }, { x: 100, y: 100 });
        close(joint(b), before);
        expect(b.angle).toBeCloseTo(90, 4);
        close(joint(c), end(b));
        close(end(a), joint(b));
    });

    it('auto-key on: dragging the hand bends the arm to reach it (two-bone IK) and keys the pose', async () => {
        const { a, b, c } = arm();
        useStore.setState({ autoKey: true } as never);
        st().seek(500);
        const goal: [number, number] = [150, 120];
        await drag(c, 'drag', () => c.set({ left: goal[0] + 50, top: goal[1] }));
        st().seek(500);
        close(joint(c), goal, 3);
        close(joint(b), end(a), 3);
        const t = st().tracks;
        for (const id of ['A', (b as Bone).animId!, (c as Bone).animId!])
            expect(t[id].keyframes.map((k) => k.time)).toEqual([0, 500]);
        expect(t.A.keyframes[0].props.angle).toBe(0); // the rest before the reach
        st().seek(0);
        expect([a.angle, b.left, c.left]).toEqual([0, 150, 250]);
    });

    it('a pinned upper arm stays: the forearm alone aims at the hand', async () => {
        const { a, b, c } = arm();
        select(a);
        st().setBonePinned(true);
        useStore.setState({ autoKey: true } as never);
        await drag(c, 'drag', () => c.set({ left: 150, top: 100 }));
        st().seek(st().currentTime);
        expect(a.angle).toBe(0);
        const [jx, jy] = joint(c);
        expect(Math.atan2(jy - 0, jx - 100)).toBeCloseTo(Math.atan2(100, 0), 3); // forearm points at it
        expect(st().tracks.A).toBeUndefined();
        void b;
    });
});

describe('pose library', () => {
    it('saves the turns shown, keys them at the playhead, mirrors left and right', () => {
        const { b, c } = arm();
        const [bid, cid] = [(b as Bone).animId!, (c as Bone).animId!];
        useStore.setState({
            tracks: {
                A: key('A', [
                    [0, { angle: 0 }],
                    [1000, { angle: 40 }],
                ]),
                [bid]: key(bid, [
                    [0, { angle: 0 }],
                    [1000, { angle: 10 }],
                ]),
            },
        } as never);
        st().seek(1000);
        const pose = st().saveRigPose('Reach')!;
        expect(pose.turns).toEqual({ A: 40, [bid]: 10, [cid]: 0 });
        expect((canvas as unknown as { rigPoses: unknown[] }).rigPoses).toHaveLength(1);

        st().seek(1500);
        expect(st().applyRigPose(pose.id, true)).toBe(3);
        const t = st().tracks;
        expect(t.A.keyframes.at(-1)).toMatchObject({ time: 1500, props: { angle: -40 } });
        expect(t[bid].keyframes.at(-1)!.props.angle).toBe(0); // takes the right arm's 0
        expect(t[cid].keyframes.map((k) => [k.time, k.props.angle])).toEqual([
            [0, 0],
            [1500, -10],
        ]);
        st().animUndo();
        expect(st().tracks[cid]).toBeUndefined();

        st().deleteRigPose(pose.id);
        expect(st().rigPoses).toEqual([]);
    });

    it('the library is saved with the page and cleared with it', () => {
        arm();
        useStore.setState({ tracks: {} } as never);
        st().saveRigPose();
        expect(st().rigPoses[0].name).toBe('Pose 1');
        expect(serializeCanvas(canvas).rigPoses).toHaveLength(1);
        canvas.clear();
        expect(st().rigPoses).toEqual([]);
    });
});

describe('copies of bones', () => {
    it('a copied arm is a second arm: own ids, the copied forearm hangs from the copied upper arm', async () => {
        const { a, b } = arm();
        const props = ['animId', 'rig', 'name'];
        const [a2, b2] = (await Promise.all([a.clone(props), b.clone(props)])) as Bone[];
        a2.set({ top: 200 });
        b2.set({ top: 200 });
        canvas.add(a2, b2);
        await Promise.resolve();
        expect(a2.animId).not.toBe('A');
        expect(b2.animId).not.toBe((b as Bone).animId);
        expect(rigOf(b2)!.parent).toBe(a2.animId);
        expect(rigOf(b)!.parent).toBe('A'); // the original is untouched
        st().seek(0);
        close(joint(b2), end(a2));
        close(joint(b), end(a));
        expect(b2.top).toBe(200); // shown at rest where it was put
    });

    it('a lone copied forearm hangs from the same upper arm', async () => {
        const { b } = arm();
        const b2 = (await b.clone(['animId', 'rig'])) as Bone;
        canvas.add(b2);
        await Promise.resolve();
        expect(b2.animId).not.toBe((b as Bone).animId);
        expect(rigOf(b2)!.parent).toBe('A');
    });
});

describe('copies of animated objects (BUG-314)', () => {
    it('a copy of a plain animated object gets its own id, so the original keeps its track', async () => {
        const { a } = arm();
        const lone = (await a.clone(['name'])) as Bone;
        lone.animId = 'solo';
        canvas.add(lone);
        await Promise.resolve();
        const copy = (await lone.clone(['animId'])) as Bone;
        canvas.add(copy);
        await Promise.resolve();
        expect(lone.animId).toBe('solo');
        expect(copy.animId).not.toBe('solo');
    });
});
