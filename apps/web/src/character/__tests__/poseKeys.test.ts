// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_BODY, DEFAULT_CAMERA, STAND_POSE, defaultCharacter } from '../schema/parse';
import type { Pose } from '../schema/types';
import { endAt, dragEnd, keepPins, reachEnd, turnJoint } from '../rig/limbDrag';
import { LIMITS } from '../rig/limits';
import { dist, type V3 } from '../rig/math';
import { buildSkeleton } from '../rig/skeleton';
import {
    EMPTY_POSE_TRACK,
    breakdownAt,
    moveKey,
    parsePoseTrack,
    putKey,
    removeKey,
    samplePoseTrack,
    setSeconds,
    type PoseKeyframe,
    type PoseTrack,
} from '../rig/poseTrack';
import { poseHandles, stageToWorld } from '../render/poseHandles';

const skel = buildSkeleton(DEFAULT_BODY);
const arm = (x: number): Pose => ({ ...STAND_POSE, joints: { upperArmL: { x, y: 0, z: 0 } } });
const key = (id: string, t: number, pose: Pose, o: Partial<PoseKeyframe> = {}): PoseKeyframe => ({
    id,
    t,
    pose,
    kind: 'key',
    easing: 'linear',
    ...o,
});
const two = (): PoseTrack =>
    putKey(putKey({ ...EMPTY_POSE_TRACK, seconds: 2 }, key('a', 0, arm(0))), key('b', 2, arm(-80)));
const upperX = (p: Pose | null) => p?.joints.upperArmL?.x ?? NaN;

describe('pose track (pro animation phase 5)', () => {
    it('in-betweens two keys with the earlier key’s easing and holds outside them', () => {
        const t = two();
        expect(upperX(samplePoseTrack(t, 1))).toBeCloseTo(-40);
        expect(upperX(samplePoseTrack(t, 0.5))).toBeCloseTo(-20);
        expect(upperX(samplePoseTrack(t, -1))).toBe(0);
        expect(upperX(samplePoseTrack(t, 5))).toBe(-80);
        const eased = putKey(t, key('a', 0, arm(0), { easing: 'auto' }));
        // smoothstep: slow out of the first key
        expect(upperX(samplePoseTrack(eased, 0.5))).toBeGreaterThan(-20);
        expect(samplePoseTrack(EMPTY_POSE_TRACK, 1)).toBeNull();
    });

    it('stepped (blocking) preview holds each key until the next one', () => {
        expect(upperX(samplePoseTrack(two(), 1.9, true))).toBe(0);
        const held = putKey(two(), key('a', 0, arm(0), { easing: 'hold' }));
        expect(upperX(samplePoseTrack(held, 1.9))).toBe(0);
    });

    it('one key per time: putting a key on a used time replaces it; moving and removing keep order', () => {
        let t = putKey(two(), key('c', 2, arm(-30)));
        expect(t.keys.map((k) => k.id)).toEqual(['a', 'c']);
        t = putKey(t, key('d', 1, arm(-10)));
        t = moveKey(t, 'a', 1.5);
        expect(t.keys.map((k) => [k.id, k.t])).toEqual([
            ['d', 1],
            ['a', 1.5],
            ['c', 2],
        ]);
        expect(removeKey(t, 'd').keys.map((k) => k.id)).toEqual(['a', 'c']);
        // inside the clip only
        expect(putKey(t, key('e', 9, arm(0))).keys.at(-1)?.t).toBe(2);
        expect(setSeconds(t, 1.2).keys.map((k) => k.id)).toEqual(['d']);
    });

    it('a breakdown is a blend of the keys around its time', () => {
        expect(upperX(breakdownAt(two(), 1, 0.25))).toBeCloseTo(-20);
        expect(breakdownAt(two(), 0, 0.5)).toBeNull();
    });

    it('reads a saved track back and drops what is broken', () => {
        const saved = JSON.parse(JSON.stringify(two()));
        expect(parsePoseTrack(saved)).toEqual(two());
        saved.keys.push(
            { id: 'x', t: 'soon' },
            { id: 'y', t: 1, kind: 'odd', easing: 'easeOutElastic' },
        );
        const back = parsePoseTrack(saved);
        expect(back?.keys.map((k) => [k.id, k.kind, k.easing])).toEqual([
            ['a', 'key', 'linear'],
            ['y', 'key', 'auto'],
            ['b', 'key', 'linear'],
        ]);
        expect(parsePoseTrack({ seconds: 2, keys: [] })).toBeNull();
        expect(parsePoseTrack(null)).toBeNull();
    });
});

describe('limb drag and pins', () => {
    it('a dragged hand reaches a point it can reach and stays inside the joint limits', () => {
        const start = endAt(skel, STAND_POSE, 'handL');
        const target: V3 = [start[0] + 10, start[1] + 25, start[2] + 15];
        const p = reachEnd(skel, STAND_POSE, 'handL', target);
        expect(dist(endAt(skel, p, 'handL'), target)).toBeLessThan(1);
        const u = p.joints.upperArmL!;
        expect(u.x).toBeGreaterThanOrEqual(LIMITS.upperArmL.x[0]);
        expect(u.x).toBeLessThanOrEqual(LIMITS.upperArmL.x[1]);
        // the other arm did not move
        expect(p.joints.upperArmR).toEqual(STAND_POSE.joints.upperArmR);
    });

    it('a dragged foot is lifted and the character stands on the other one', () => {
        const start = endAt(skel, STAND_POSE, 'footR');
        const target: V3 = [start[0], start[1] + 20, start[2] + 20];
        const p = dragEnd(skel, STAND_POSE, 'footR', target, {});
        expect(p.ground).toBe('left');
        expect(dist(endAt(skel, p, 'footR'), target)).toBeLessThan(1.5);
    });

    it('a pinned hand stays where it was while the spine bends', () => {
        const pin = endAt(skel, STAND_POSE, 'handR');
        const bent = turnJoint(skel, STAND_POSE, 'spine1', { x: 25, y: 10, z: 0 }, { handR: pin });
        expect(bent.joints.spine1).toEqual({ x: 25, y: 10, z: 0 });
        expect(dist(endAt(skel, bent, 'handR'), pin)).toBeLessThan(0.5);
        // without the pin the hand goes with the body
        const free = turnJoint(skel, STAND_POSE, 'spine1', { x: 25, y: 10, z: 0 }, {});
        expect(dist(endAt(skel, free, 'handR'), pin)).toBeGreaterThan(3);
        // turning a joint of the pinned limb itself wins over its pin
        const own = turnJoint(
            skel,
            STAND_POSE,
            'upperArmR',
            { x: -60, y: 0, z: 0 },
            { handR: pin },
        );
        expect(own.joints.upperArmR?.x).toBe(-60);
        expect(keepPins(skel, STAND_POSE, {})).toBe(STAND_POSE);
    });

    it('stage points and world points go both ways (any camera turn)', () => {
        const c = { ...defaultCharacter(), rig: { pose: STAND_POSE } };
        const camera = { ...DEFAULT_CAMERA, yaw: 35, pitch: 20 };
        const view = poseHandles(c, camera);
        const hand = view.handles.find((h) => h.end === 'handL')!;
        const back = stageToWorld(camera, view, hand.x, hand.y, hand.depth);
        expect(dist(back, endAt(buildSkeleton(c.body), STAND_POSE, 'handL'))).toBeLessThan(0.01);
    });
});
