// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { defaultCharacter } from '@/character/schema/parse';
import { PAIR_ACTIONS, buildPairClip } from '../acting/pairClip';
import { bakeClip } from '../clips/bake';
import { pairRecipe, readClipRecipe } from '../clips/recipe';
import { newScene } from '../schema/parse';
import type { Scene } from '../schema/types';

const two = (): Scene => {
    const s = newScene();
    const one = s.actors[0] ?? {
        id: 'a1',
        x: -80,
        z: 0,
        facing: 0,
        lookAt: null,
        character: defaultCharacter('A'),
    };
    return {
        ...s,
        actors: [
            { ...one, id: 'a1', x: -80 },
            { ...one, id: 'a2', x: 80, character: defaultCharacter('B') },
        ],
    };
};
const xs = (clip: NonNullable<ReturnType<typeof buildPairClip>>, i: number) =>
    clip.frames[i].scene.actors.map((a) => a.x);
const gap = (v: number[]) => Math.abs(v[1] - v[0]);

describe('two together', () => {
    it('makes a clip of every action', () => {
        const scene = two();
        for (const a of PAIR_ACTIONS)
            expect(buildPairClip(scene, 'a1', 'a2', a.id, 3)?.frames.length, a.id).toBeGreaterThan(
                10,
            );
    });

    it('steps in, holds and steps back', () => {
        const clip = buildPairClip(two(), 'a1', 'a2', 'handshake', 4)!;
        const n = clip.frames.length;
        const mid = Math.floor(n / 2);
        expect(gap(xs(clip, 0))).toBeGreaterThan(gap(xs(clip, mid)) + 80);
        expect(gap(xs(clip, n - 1))).toBeCloseTo(gap(xs(clip, 0)), 0);
        // the joined hands pump while held
        const elbow = (i: number) => clip.frames[i].scene.actors[0].character.rig.pose.joints;
        expect(elbow(mid).lowerArmR).not.toEqual(elbow(mid + 2).lowerArmR);
    });

    it('is null for one person or an unknown action, and survives the save', () => {
        const scene = two();
        expect(buildPairClip(scene, 'a1', 'a1', 'hug', 4)).toBeNull();
        expect(buildPairClip(scene, 'a1', 'a2', 'nope', 4)).toBeNull();
        const r = pairRecipe(scene, 'a1', 'a2', 'high-five', 3);
        expect(readClipRecipe(JSON.parse(JSON.stringify(r)))).toEqual(r);
        expect(bakeClip(r)!.meta.count).toBe(36);
    });
});
