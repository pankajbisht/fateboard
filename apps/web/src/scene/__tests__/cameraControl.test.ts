// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { defaultCharacter } from '@/character/schema/parse';
import { DEFAULT_ACTING } from '@/character/acting/types';
import { distanceTo, dollyBy, frameEveryone, orbitBy, panBy, targetOf } from '../camera/control';
import { CAMERA_MOVES } from '../camera/moves';
import { makeView, project } from '../camera/projection';
import { bakeSceneRecipe } from '../clips/bake';
import { actingRecipe, comboRecipe, pairRecipe, readClipRecipe } from '../clips/recipe';
import { COMBO_PRESETS } from '../combat/choreo';
import { newScene } from '../schema/parse';
import type { Scene, SceneCamera } from '../schema/types';

const scene = (): Scene => ({
    ...newScene(),
    actors: [-80, 80].map((x, i) => ({
        id: `a${i + 1}`,
        x,
        z: 0,
        facing: 90,
        lookAt: null,
        character: defaultCharacter(`P${i + 1}`),
    })),
});
const s = scene();
const target = targetOf(s);
const seen = (cam: SceneCamera, p = target) => project(makeView(cam, s.frame.aspect), p)!;

describe('moving the camera by hand', () => {
    it('circles the cast: they stay where they were in the picture', () => {
        const cam = orbitBy(s.camera, target, 60, 15);
        expect(cam.yaw).toBeCloseTo((s.camera.yaw + 60) % 360);
        expect(seen(cam)[0]).toBeCloseTo(seen(s.camera)[0], 3);
        expect(seen(cam)[1]).toBeCloseTo(seen(s.camera)[1], 3);
        expect(distanceTo(cam, target)).toBeCloseTo(distanceTo(s.camera, target), 3);
    });

    it('comes closer and slides the way asked', () => {
        const near = dollyBy(s.camera, target, 0.5);
        expect(distanceTo(near, target)).toBeCloseTo(distanceTo(s.camera, target) / 2);
        const slid = panBy(s.camera, target, 0.1, 0);
        expect(seen(slid)[0]).toBeGreaterThan(seen(s.camera)[0] + 20);
    });

    it('frames everyone again after being lost', () => {
        const lost = panBy(dollyBy(s.camera, target, 0.1), target, 3, 0);
        const cam = frameEveryone({ ...s, camera: lost });
        const view = makeView(cam, s.frame.aspect);
        for (const a of s.actors) {
            const p = project(view, [a.x, 0, a.z])!;
            expect(p[0]).toBeGreaterThan(0);
            expect(p[0]).toBeLessThan(view.width);
        }
    });
});

describe('camera moves in a clip', () => {
    const combo = COMBO_PRESETS.all[0];

    it('draws every frame whole, with everyone, through its own camera', () => {
        for (const { id } of CAMERA_MOVES) {
            const r = comboRecipe(s, combo, ['a1', 'a2'], { camera: id })!;
            expect(readClipRecipe(JSON.parse(JSON.stringify(r))), id).toEqual(r);
            const clip = bakeSceneRecipe(r)!;
            expect(clip.fullFrom, id).toBe(0);
            expect(clip.frames[0].scene.actors, id).toHaveLength(2);
            const places = new Set(clip.frames.map((f) => f.scene.camera.position.join()));
            // two fighters trading blows stay put, so following them holds the camera
            if (id !== 'follow') expect(places.size, id).toBeGreaterThan(1);
        }
        const plain = bakeSceneRecipe(comboRecipe(s, combo, ['a1', 'a2'])!)!;
        expect(plain.fullFrom).toBe(plain.frames.length);
    });

    it('follows a walker, keeping them in view', () => {
        const walk = { ...DEFAULT_ACTING, posture: 'walk' as const, seconds: 6 };
        const x = (camera?: 'follow') => {
            const clip = bakeSceneRecipe(actingRecipe(s, ['a1'], walk, undefined, camera))!;
            const f = clip.frames[clip.frames.length - 1];
            const a = f.scene.actors.find((q) => q.id === 'a1')!;
            return project(makeView(f.scene.camera, s.frame.aspect), [a.x, 100, a.z])![0];
        };
        const start = seen(s.camera, [-80, 100, 0])[0];
        expect(Math.abs(x('follow') - start)).toBeLessThan(Math.abs(x() - start) / 2);
    });

    it('works for two together', () => {
        const r = pairRecipe(s, 'a1', 'a2', 'handshake', 3, 'circle');
        expect(readClipRecipe(JSON.parse(JSON.stringify(r)))).toEqual(r);
        expect(bakeSceneRecipe(r)!.fullFrom).toBe(0);
    });
});
