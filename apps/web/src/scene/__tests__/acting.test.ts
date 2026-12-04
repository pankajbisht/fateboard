// @vitest-environment node
/**
 * Acting clips (docs/COMBAT_PACK.md "Acting clips", 2026-12-04, owner: "animation on a single character … posture,
 * eye, hair, mouth … on single, double and more characters"): one to five characters breathe, blink, talk, wave and
 * have their hair blown, baked into drawings for the timeline like a fight clip.
 */
import { describe, expect, it } from 'vitest';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import type { Pose } from '@/character/schema/types';
import { buildActingClip } from '../acting/clip';
import { DEFAULT_ACTING, parseActing, type Acting } from '@/character/acting/types';
import { lookToward } from '../layout/lookAt';
import { newScene } from '../schema/parse';
import type { Scene, SceneActor } from '../schema/types';

const actor = (id: string, r: number, x: number, lookAt: string | null = null): SceneActor => ({
    id,
    character: fromRecipe(RECIPES[r], id),
    x,
    z: 0,
    facing: 0,
    lookAt,
});
const solo = (): Scene => ({ ...newScene(), actors: [actor('a', 4, 0)] });
const trio = (): Scene => ({
    ...newScene(),
    actors: [actor('a', 4, -120), actor('b', 8, 0), actor('c', 2, 120)],
});
const act = (o: Partial<Acting> = {}): Acting => ({
    posture: 'breathe',
    eyes: 'blink',
    mouth: 'talk',
    hair: 'breeze',
    seconds: 4,
    ...o,
});
const of = (s: Scene, id: string) => s.actors.find((x) => x.id === id)!;
const joint = (p: Pose, j: keyof Pose['joints']) => p.joints[j] ?? { x: 0, y: 0, z: 0 };

describe('acting clip: one character', () => {
    it('every frame holds the character; it breathes, blinks, talks and its hair moves', () => {
        const clip = buildActingClip(solo(), ['a'], act())!;
        expect(clip.fps).toBe(12);
        expect(clip.frames).toHaveLength(48);
        expect(clip.hits).toEqual([]);
        expect(clip.fullFrom).toBe(clip.frames.length);
        // the place is drawn once; the frames hold only the people
        expect(clip.base.actors).toHaveLength(0);
        expect(clip.frames.every((f) => f.scene.actors.length === 1)).toBe(true);
        const a = clip.frames.map((f) => of(f.scene, 'a').character);
        expect(Math.max(...a.map((c) => c.face.blink))).toBeGreaterThan(0.9);
        expect(a.filter((c) => c.face.blink === 0).length).toBeGreaterThan(30);
        expect(new Set(a.map((c) => c.face.viseme)).size).toBeGreaterThanOrEqual(3);
        const wind = a.map((c) => c.effects?.wind ?? 0);
        expect(Math.min(...wind)).toBeGreaterThan(0);
        expect(new Set(wind.map((w) => w.toFixed(2))).size).toBeGreaterThan(3);
        const chest = a.map((c) => joint(c.rig.pose, 'chest').x);
        expect(Math.max(...chest) - Math.min(...chest)).toBeGreaterThan(1.5);
        // the pose is the clip's own (the body follows it, not the age defaults)
        expect(a[0].body.overridden).toContain('posture');
    });

    it('is the same every time (a saved recipe draws the same clip) and a loop starts on the pose', () => {
        const s = solo();
        expect(JSON.stringify(buildActingClip(s, ['a'], act()))).toBe(
            JSON.stringify(buildActingClip(s, ['a'], act())),
        );
        const clip = buildActingClip(s, ['a'], act({ posture: 'breathe' }))!;
        const start = of(clip.frames[0].scene, 'a').character.rig.pose;
        const pose = of(s, 'a').character.rig.pose;
        expect(joint(start, 'chest').x).toBeCloseTo(joint(pose, 'chest').x, 5);
    });

    it('a still clip changes nothing but what was chosen', () => {
        const s = solo();
        const clip = buildActingClip(s, ['a'], {
            posture: 'still',
            eyes: 'blink',
            mouth: 'still',
            hair: 'still',
            seconds: 2,
        })!;
        const pose = JSON.stringify(of(s, 'a').character.rig.pose.joints);
        for (const f of clip.frames) {
            const c = of(f.scene, 'a').character;
            expect(JSON.stringify(c.rig.pose.joints)).toBe(pose);
            expect(c.face.viseme).toBe('rest');
            expect(c.effects?.wind ?? 0).toBe(0);
        }
    });

    it('glancing moves the eyes now and then and still blinks; laughing and smiling change the emotion', () => {
        const s = solo();
        const clip = buildActingClip(s, ['a'], act({ eyes: 'glance', mouth: 'laugh' }))!;
        const faces = clip.frames.map((f) => of(f.scene, 'a').character);
        const spots = new Set(faces.map((c) => `${c.face.gaze.x},${c.face.gaze.y}`));
        expect(spots.size).toBeGreaterThan(1);
        expect(spots.size).toBeLessThan(10);
        expect(Math.max(...faces.map((c) => c.face.blink))).toBeGreaterThan(0.9);
        expect(faces.every((c) => c.emotion.id === 'laughing')).toBe(true);
        const smile = buildActingClip(s, ['a'], act({ mouth: 'smile' }))!.frames.map(
            (f) => of(f.scene, 'a').character.emotion,
        );
        expect(smile[0]).toEqual({ id: 'happy', intensity: 0 });
        expect(smile[smile.length - 1].intensity).toBeCloseTo(0.9, 5);
    });

    it('a wave lifts the right arm, waves it and puts it back down by the end', () => {
        const s = solo();
        const clip = buildActingClip(s, ['a'], act({ posture: 'wave' }))!;
        const rest = joint(of(s, 'a').character.rig.pose, 'upperArmR');
        const arm = clip.frames.map((f) => joint(of(f.scene, 'a').character.rig.pose, 'upperArmR'));
        const mid = arm[Math.floor(arm.length / 2)];
        expect(Math.abs(mid.x - rest.x)).toBeGreaterThan(45);
        const twist = arm.slice(16, 32).map((e) => e.y);
        expect(Math.max(...twist) - Math.min(...twist)).toBeGreaterThan(15);
        const end = arm[arm.length - 1];
        expect(Math.abs(end.x - rest.x)).toBeLessThan(3);
        const hands = clip.frames.map((f) => of(f.scene, 'a').character.rig.pose.handShapeR);
        expect(hands).toContain('wave');
    });

    it('looking at someone: the head keeps that look and nods on top of it', () => {
        const s: Scene = { ...newScene(), actors: [actor('a', 4, -80, 'b'), actor('b', 8, 80)] };
        const clip = buildActingClip(s, ['a'], act({ posture: 'nod' }))!;
        const look = lookToward(of(s, 'a'), of(s, 'b')).rig.pose.headLook;
        const heads = clip.frames.map((f) => of(f.scene, 'a'));
        expect(heads.every((x) => x.lookAt === null)).toBe(true);
        expect(heads.every((x) => x.character.rig.pose.headLook.yaw === look.yaw)).toBe(true);
        const pitch = heads.map((x) => x.character.rig.pose.headLook.pitch);
        expect(Math.min(...pitch)).toBeLessThan(look.pitch - 6);
        // the one looked at stays as it is, looking where it looked
        expect(clip.frames.every((f) => of(f.scene, 'b').lookAt === null)).toBe(true);
    });
});

describe('acting clip: several characters', () => {
    it('each chosen one moves on its own timing; the others stand still in every frame', () => {
        const s = trio();
        const clip = buildActingClip(s, ['a', 'b'], act())!;
        expect(clip.frames.every((f) => f.scene.actors.length === 3)).toBe(true);
        const blinks = (id: string) =>
            clip.frames.map((f) => of(f.scene, id).character.face.blink > 0.5);
        expect(blinks('a')).not.toEqual(blinks('b'));
        const c = of(s, 'c');
        for (const f of clip.frames) expect(of(f.scene, 'c').character).toBe(c.character);
    });

    it('everyone at once: all five can be chosen', () => {
        const s: Scene = {
            ...newScene(),
            actors: [0, 1, 2, 3, 4].map((i) => actor(`p${i}`, i, -200 + i * 100)),
        };
        const clip = buildActingClip(
            s,
            s.actors.map((x) => x.id),
            act({ seconds: 2 }),
        )!;
        expect(clip.frames).toHaveLength(24);
        for (const x of s.actors) {
            const v = clip.frames.map((f) => of(f.scene, x.id).character.face.viseme);
            expect(new Set(v).size).toBeGreaterThan(1);
        }
    });

    it('taking turns: one mouth moves at a time and everyone gets a turn', () => {
        const s = trio();
        const clip = buildActingClip(s, ['a', 'b', 'c'], act({ mouth: 'turns', seconds: 6 }))!;
        const talking = clip.frames.map((f) =>
            f.scene.actors.filter((x) => x.character.face.viseme !== 'rest').map((x) => x.id),
        );
        expect(talking.every((t) => t.length <= 1)).toBe(true);
        expect(new Set(talking.flat())).toEqual(new Set(['a', 'b', 'c']));
    });
});

describe('acting clip: limits and input', () => {
    it('refuses no characters or unknown ones', () => {
        expect(buildActingClip(solo(), [], act())).toBeNull();
        expect(buildActingClip(solo(), ['nobody'], act())).toBeNull();
    });

    it('long clips stay within the drawing limit at a lower frame rate', () => {
        const clip = buildActingClip(solo(), ['a'], act({ seconds: 10 }), { maxDrawings: 60 })!;
        expect(clip.frames.length).toBeLessThanOrEqual(60);
        expect((clip.frames.length / clip.fps).toFixed(1)).toBe('10.0');
    });

    it('reads a saved choice, falling back on unknown motions and clamping the length', () => {
        expect(parseActing(null)).toBeNull();
        expect(parseActing({ posture: 'fly', eyes: 'blink', seconds: 99 })).toEqual({
            ...DEFAULT_ACTING,
            posture: DEFAULT_ACTING.posture,
            eyes: 'blink',
            seconds: 10,
        });
        expect(parseActing(act({ hair: 'gusts', seconds: 0 }))).toEqual(
            act({ hair: 'gusts', seconds: 1 }),
        );
    });
});
