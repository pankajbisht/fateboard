// @vitest-environment node
/**
 * Keyed poses as a page clip (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"): the recipe saves the
 * track, reads back with the same key, and bakes one drawing per frame from the in-betweened poses.
 */
import { describe, expect, it } from 'vitest';
import { actTiming } from '@/character/acting/act';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import { putKey, EMPTY_POSE_TRACK, type PoseTrack } from '@/character/rig/poseTrack';
import { DEFAULT_CAMERA, STAND_POSE } from '@/character/schema/parse';
import type { Pose } from '@/character/schema/types';
import { bakeClip } from '../clips/bake';
import { keysRecipe, readClipRecipe, recipeKey } from '../clips/recipe';

const character = fromRecipe(RECIPES[4], 'k');
const raised = (x: number): Pose => ({
    ...STAND_POSE,
    joints: { ...STAND_POSE.joints, upperArmL: { x, y: 0, z: 20 } },
});
const track = (): PoseTrack =>
    [0, 1, 2].reduce(
        (t, s) =>
            putKey(t, { id: `k${s}`, t: s, pose: raised(-60 * s), kind: 'key', easing: 'auto' }),
        { ...EMPTY_POSE_TRACK, seconds: 2 },
    );

describe('keyed pose clips', () => {
    it('read back from a save with the same key; stepped is a different clip', () => {
        const r = keysRecipe(character, DEFAULT_CAMERA, track());
        const back = readClipRecipe(JSON.parse(JSON.stringify(r)));
        expect(back).toMatchObject({ kind: 'keys', track: { seconds: 2 } });
        expect(recipeKey(back!)).toBe(recipeKey(r));
        const stepped = keysRecipe(character, DEFAULT_CAMERA, track(), true);
        expect(readClipRecipe(JSON.parse(JSON.stringify(stepped)))).toMatchObject({
            stepped: true,
        });
        expect(recipeKey(stepped)).not.toBe(recipeKey(r));
        expect(readClipRecipe({ ...r, track: { seconds: 2, keys: [] } })).toBeNull();
    });

    it('bakes a drawing per frame: the pose moves between keys, and holds when stepped', () => {
        const { n, fps } = actTiming(2);
        const clip = bakeClip(keysRecipe(character, DEFAULT_CAMERA, track()))!;
        expect(clip.meta).toMatchObject({ count: n, fps, hits: [] });
        const svg = (i: number) => clip.frame(i).svg;
        expect(svg(0)).not.toBe(svg(Math.round(fps / 2)));
        // one frame for the whole clip: every drawing has the same box
        expect(clip.frame(0).box).toEqual(clip.frame(n - 1).box);
        // the last drawing is the key on the clip's end
        const last = bakeClip(
            keysRecipe(character, DEFAULT_CAMERA, { ...track(), keys: track().keys.slice(2) }),
        )!;
        expect(clip.frame(n - 1).svg).toBe(last.frame(0).svg);
        expect(clip.frame(n - 2).svg).not.toBe(last.frame(0).svg);

        const held = bakeClip(keysRecipe(character, DEFAULT_CAMERA, track(), true))!;
        expect(held.frame(1).svg).toBe(held.frame(Math.round(fps) - 1).svg);
        expect(held.frame(Math.round(fps)).svg).not.toBe(held.frame(1).svg);
    });
});
