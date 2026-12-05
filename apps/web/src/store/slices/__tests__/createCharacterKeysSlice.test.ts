/**
 * Character Studio skeleton keys (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"): keying whole poses
 * on a track, breakdowns, and posing by joints and by dragging hands and feet, with pins, through the studio's own
 * history (one undo step per slider or drag).
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- the harness and fake canvas are untyped */
import { describe, expect, it, vi } from 'vitest';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import { endAt } from '@/character/rig/limbDrag';
import { dist, type V3 } from '@/character/rig/math';
import { buildSkeleton } from '@/character/rig/skeleton';
import type { Pose } from '@/character/schema/types';
import { createHarness } from '@/test/sliceHarness';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createCharacterSlice } from '../createCharacterSlice';
import { createCharacterKeysSlice, type CharacterKeysSlice } from '../createCharacterKeysSlice';

const character = fromRecipe(RECIPES[4], 'posed');
const skel = buildSkeleton(character.body);
const make = () => {
    const h = createHarness<CharacterKeysSlice & Record<string, any>>(
        [createCharacterSlice as any, createCharacterKeysSlice as any],
        {
            canvas: createFakeCanvas(),
            saveState: vi.fn(),
            pauseHistory: vi.fn(),
            resumeHistory: vi.fn(),
            showToast: vi.fn(),
        },
    );
    h.set({ studioCharacter: character });
    return h;
};
const pose = (h: ReturnType<typeof make>): Pose => h.get().studioCharacter.rig.pose;
const armX = (p: Pose) => p.joints.upperArmL?.x ?? 0;

describe('keying poses', () => {
    it('keys the studio pose at the playhead; keying the same time again replaces it', () => {
        const h = make();
        expect(h.get().keyStudioPose()).toBe(true);
        const first = h.get().poseTrack.keys[0];
        expect(first).toMatchObject({ t: 0, kind: 'key', easing: 'auto' });
        h.get().turnStudioJoint('upperArmL', { x: -70, y: 0, z: 20 });
        h.get().keyStudioPose();
        expect(h.get().poseTrack.keys).toHaveLength(1);
        expect(h.get().poseTrack.keys[0].id).toBe(first.id);
        expect(armX(h.get().poseTrack.keys[0].pose)).toBe(-70);

        h.get().setPoseKeyTime(2);
        h.get().keyStudioPose();
        h.get().setPoseKeyTime(1);
        h.get().keyStudioPose('inbetween');
        expect(h.get().poseTrack.keys.map((k: any) => [k.t, k.kind])).toEqual([
            [0, 'key'],
            [1, 'inbetween'],
            [2, 'key'],
        ]);
        // nothing to key without a character
        h.set({ studioCharacter: null });
        expect(h.get().keyStudioPose()).toBe(false);
    });

    it('a breakdown between two keys is shown in the studio and keyed as a breakdown', () => {
        const h = make();
        h.get().turnStudioJoint('upperArmL', { x: 0, y: 0, z: 20 });
        h.get().keyStudioPose();
        h.get().setPoseKeyTime(2);
        h.get().turnStudioJoint('upperArmL', { x: -80, y: 0, z: 20 });
        h.get().keyStudioPose();
        h.get().setPoseKeyTime(1);
        expect(h.get().keyPoseBreakdown(0.25)).toBe(true);
        expect(armX(pose(h))).toBeCloseTo(-20);
        expect(pose(h).name).toBe('Breakdown 25%');
        expect(h.get().poseTrack.keys[1]).toMatchObject({ t: 1, kind: 'breakdown' });
        // at a key's own time there is nothing to break down
        h.get().setPoseKeyTime(2);
        expect(h.get().keyPoseBreakdown(0.5)).toBe(false);
    });

    it('going to a key shows its pose; a shorter clip drops later keys and keeps the playhead inside', () => {
        const h = make();
        h.get().keyStudioPose();
        h.get().setPoseTrackSeconds(4);
        h.get().setPoseKeyTime(3);
        h.get().turnStudioJoint('upperArmL', { x: -90, y: 0, z: 20 });
        h.get().keyStudioPose();
        const [a, b] = h.get().poseTrack.keys;
        h.get().goToPoseKey(a.id);
        expect(h.get().poseKeyTime).toBe(0);
        expect(pose(h)).toEqual(a.pose);
        h.get().setPoseKeyEasing(b.id, 'linear');
        h.get().setPoseKeyKind(b.id, 'breakdown');
        expect(h.get().poseTrack.keys[1]).toMatchObject({ easing: 'linear', kind: 'breakdown' });
        h.get().setPoseKeyTime(3);
        h.get().setPoseTrackSeconds(2);
        expect(h.get().poseTrack.keys.map((k: any) => k.id)).toEqual([a.id]);
        expect(h.get().poseKeyTime).toBe(2);
        h.get().movePoseKey(a.id, 1.5);
        expect(h.get().poseTrack.keys[0].t).toBe(1.5);
        h.get().removePoseKey(a.id);
        h.get().clearPoseTrack();
        expect(h.get().poseTrack).toEqual({ seconds: 2, keys: [] });
    });
});

describe('posing by joints and by hands and feet', () => {
    it('a slider drag on one joint is one undo step, and the pose becomes a custom one', () => {
        const h = make();
        const before = pose(h);
        for (const x of [-10, -20, -30]) h.get().turnStudioJoint('spine1', { x, y: 0, z: 0 });
        expect(pose(h).joints.spine1).toEqual({ x: -30, y: 0, z: 0 });
        expect(pose(h)).toMatchObject({ id: 'custom', name: 'Custom pose' });
        h.get().studioUndo();
        expect(pose(h)).toEqual(before);
    });

    it('a pinned hand stays put while the body bends; unpinning lets it go', () => {
        const h = make();
        h.get().toggleStudioPin('handR');
        const pin = h.get().studioPins.handR as V3;
        expect(pin).toEqual(endAt(skel, pose(h), 'handR'));
        h.get().turnStudioJoint('spine1', { x: 25, y: 10, z: 0 });
        expect(dist(endAt(skel, pose(h), 'handR'), pin)).toBeLessThan(0.5);
        h.get().toggleStudioPin('handR');
        expect(h.get().studioPins).toEqual({});
    });

    it('dragging a hand moves it to the point', () => {
        const h = make();
        const start = endAt(skel, pose(h), 'handL');
        const target: V3 = [start[0] + 8, start[1] + 20, start[2] + 12];
        h.get().dragStudioEnd('handL', target);
        expect(dist(endAt(skel, pose(h), 'handL'), target)).toBeLessThan(1);
    });
});
