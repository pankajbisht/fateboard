// @vitest-environment node
/**
 * Acting clips, second pass (docs/COMBAT_PACK.md §10, owner 2026-12-04: "you missed lot of common animation like
 * walking, running, speaking, and … fighting … general action of humans"): moving, talking with the hands,
 * gestures, feelings and fighting on one's own, on the same baked clips as before.
 */
import { describe, expect, it } from 'vitest';
import { actPose, actTiming, skeletonOf } from '@/character/acting/act';
import { faceTracks } from '@/character/acting/face';
import type { Moved } from '@/character/acting/gait';
import { travelOf } from '@/character/acting/travel';
import { POSTURES, parseActing, postureDef, type Acting } from '@/character/acting/types';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import { solveFK, type Posed } from '@/character/rig/fk';
import { footBottom, ground, heelOf } from '@/character/rig/grounding';
import { clampPose } from '@/character/rig/limits';
import type { Character, JointId, Pose } from '@/character/schema/types';
import { seeded } from '@fateboard/core/random';
import { buildActingClip } from '../acting/clip';
import { newScene } from '../schema/parse';
import type { Scene } from '../schema/types';

const person = (r: number, id = `p${r}`): Character => fromRecipe(RECIPES[r], id);
const act = (o: Partial<Acting> = {}): Acting => ({
    posture: 'walk',
    eyes: 'still',
    mouth: 'still',
    hair: 'still',
    seconds: 4,
    ...o,
});
/** every frame of one character's body motion, as the clips make it */
function frames(c: Character, a: Acting, o: { ramp?: boolean; seed?: number } = {}): Moved[] {
    const { n } = actTiming(a.seconds);
    return Array.from({ length: n }, (_, i) =>
        actPose(c, a, { i, n, seconds: a.seconds, seed: o.seed ?? 5, ramp: o.ramp }),
    );
}
const posedOf = (c: Character, p: Pose): Posed => {
    const skel = skeletonOf(c.body);
    const q = clampPose(p);
    return ground(skel, solveFK(skel, q), q.ground);
};
/** height of the lowest foot point over the floor */
const lowestFoot = (c: Character, p: Pose) => {
    const skel = skeletonOf(c.body);
    const posed = posedOf(c, p);
    return Math.min(footBottom(skel, posed, 'L'), footBottom(skel, posed, 'R'));
};
const joint = (p: Pose, j: JointId) => p.joints[j] ?? { x: 0, y: 0, z: 0 };
const solo = (facing: number): Scene => ({
    ...newScene(),
    actors: [{ id: 'a', character: person(4, 'a'), x: 0, z: 0, facing, lookAt: null }],
});

describe('acting: the list of body motions', () => {
    it('covers moving, talking, gestures, feelings and fighting, each in one group', () => {
        const ids = POSTURES.map((p) => p.id as string);
        for (const id of ['walk', 'run', 'sneak', 'march', 'jump', 'dance', 'talk-hands', 'clap'])
            expect(ids).toContain(id);
        for (const id of ['cheer', 'cry', 'laugh', 'shadow-box', 'kicks', 'dodge', 'fight-stance'])
            expect(ids).toContain(id);
        expect(new Set(ids).size).toBe(ids.length);
        // groups are listed together (the select shows one heading per group)
        const groups = POSTURES.map((p) => p.group);
        const order = groups.filter((g, i) => g !== groups[i - 1]);
        expect(new Set(order).size).toBe(order.length);
    });

    it('every motion gives a sound pose on every frame, on a child and on two adults', () => {
        for (const r of [0, 2, 4]) {
            const c = person(r);
            for (const { id } of POSTURES) {
                const all = frames(c, act({ posture: id, seconds: 2 }));
                for (const m of all) {
                    const nums = [
                        ...Object.values(m.pose.joints).flatMap((e) => [e.x, e.y, e.z]),
                        m.pose.rootOffset.y,
                        m.pose.rootRotation.yaw,
                    ];
                    expect(nums.every(Number.isFinite), `${id} on recipe ${r}`).toBe(true);
                    // nobody sinks into the floor (a few mm of a foot bending to stand are fine)
                    expect(lowestFoot(c, m.pose), `${id} on recipe ${r}`).toBeGreaterThan(-2.5);
                }
            }
        }
    });
});

describe('acting: walking and running', () => {
    it('on the spot a walk loops: the frame after the last is the first, feet take turns on the floor', () => {
        const c = person(4);
        const a = act({ posture: 'walk' });
        const all = frames(c, a);
        const n = all.length;
        const after = actPose(c, a, { i: n, n, seconds: a.seconds, seed: 5 });
        expect(joint(after.pose, 'upperLegL').x).toBeCloseTo(joint(all[0].pose, 'upperLegL').x, 4);
        const feet = new Set(all.map((m) => m.foot));
        expect(feet).toEqual(new Set(['L', 'R']));
        expect(all.some((m) => m.pose.ground === 'left')).toBe(true);
        expect(all.some((m) => m.pose.ground === 'right')).toBe(true);
        // never in the air, legs swing well apart
        expect(all.every((m) => m.lift === null)).toBe(true);
        const hips = all.map((m) => joint(m.pose, 'upperLegL').x);
        expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(30);
    });

    it('the planted foot never slides: the body moves over it as much as it moves back', () => {
        for (const posture of ['walk', 'run', 'sneak', 'march'] as const)
            for (const r of [2, 4]) {
                const c = person(r);
                const skel = skeletonOf(c.body);
                const all = frames(c, act({ posture }), { ramp: true });
                const went = travelOf(skel, all);
                const posed = all.map((m) => posedOf(c, m.pose));
                let checked = 0;
                for (let i = 1; i < all.length; i++) {
                    const s = all[i].foot;
                    if (!s || all[i - 1].foot !== s) continue;
                    const heel = heelOf(skel, posed[i], s)[1] <= posed[i].pos[`toe${s}`][1];
                    const at = (p: Posed) => (heel ? heelOf(skel, p, s) : p.pos[`toe${s}`]);
                    const before = at(posed[i - 1])[2] + went[i - 1][1];
                    const now = at(posed[i])[2] + went[i][1];
                    // a stride growing or shrinking under the foot (setting off, stopping) may give 2 cm
                    const ramping = i < 10 || i > all.length - 10;
                    expect(Math.abs(now - before), `${posture} frame ${i}`).toBeLessThan(
                        ramping ? 2 : 0.01,
                    );
                    checked++;
                }
                expect(checked).toBeGreaterThan(10);
                // it gets somewhere, forward
                expect(went[went.length - 1][1]).toBeGreaterThan(posture === 'sneak' ? 50 : 150);
            }
    });

    it('across a scene: starts and stops standing, goes the way it faces, the others stay', () => {
        const s = solo(90);
        const clip = buildActingClip(s, ['a'], act({ posture: 'walk' }))!;
        const a = clip.frames.map((f) => f.scene.actors[0]);
        // facing 90° is +x: it walks along x and not toward the camera
        expect(a[a.length - 1].x).toBeGreaterThan(150);
        expect(Math.abs(a[a.length - 1].z)).toBeLessThan(10);
        expect(a.every((x, i) => i === 0 || x.x >= a[i - 1].x - 0.01)).toBe(true);
        for (const k of [0, a.length - 1]) {
            const p = a[k].character.rig.pose;
            expect(Math.abs(joint(p, 'upperLegL').x - joint(p, 'upperLegR').x)).toBeLessThan(1);
        }
        // on the spot: the same steps, nobody moves over the floor
        const still = buildActingClip(s, ['a'], act({ posture: 'walk', across: false }))!;
        expect(still.frames.every((f) => f.scene.actors[0].x === 0)).toBe(true);
    });

    it('a runner leaves the floor between strides; a jumper goes up and comes back down', () => {
        const c = person(4);
        const run = frames(c, act({ posture: 'run' }));
        const flying = run.filter((m) => m.pose.ground === 'air');
        expect(flying.length).toBeGreaterThan(4);
        expect(Math.max(...flying.map((m) => lowestFoot(c, m.pose)))).toBeGreaterThan(3);
        expect(run.some((m) => m.pose.handShapeL === 'fist')).toBe(true);

        const jump = frames(c, act({ posture: 'jump', seconds: 3 }));
        const heights = jump.map((m) => lowestFoot(c, m.pose));
        expect(Math.max(...heights)).toBeGreaterThan(25);
        // it lands and stands: the last frames are on the floor, legs straight
        expect(Math.abs(heights[heights.length - 1])).toBeLessThan(1);
        expect(joint(jump[jump.length - 1].pose, 'lowerLegL').x).toBeLessThan(10);
        // it crouches first (anticipation)
        const knees = jump.map((m) => joint(m.pose, 'lowerLegL').x);
        expect(Math.max(...knees.slice(0, Math.floor(knees.length / 2)))).toBeGreaterThan(50);
    });
});

describe('acting: talking, gestures and feelings', () => {
    it('talking with the hands: the hands move through gestures, differently per person, and come back', () => {
        const c = person(4);
        const own = c.rig.pose;
        const a = act({ posture: 'talk-hands', seconds: 6 });
        const one = frames(c, a, { seed: 1 }).map((m) => m.pose);
        const two = frames(c, a, { seed: 99 }).map((m) => m.pose);
        const raise = (p: Pose) => joint(p, 'upperArmR').x + joint(p, 'upperArmL').x;
        expect(Math.min(...one.map(raise))).toBeLessThan(raise(own) - 30);
        expect(one.map(raise).join()).not.toBe(two.map(raise).join());
        const last = one[one.length - 1];
        expect(Math.abs(joint(last, 'upperArmR').x - joint(own, 'upperArmR').x)).toBeLessThan(3);
    });

    it('clapping brings the hands together and apart again and again', () => {
        const c = person(4);
        const all = frames(c, act({ posture: 'clap', seconds: 3 }));
        const gap = all.map((m) => {
            const p = posedOf(c, m.pose);
            return Math.abs(p.pos.handL[0] - p.pos.handR[0]);
        });
        const mid = gap.slice(8, 28);
        expect(Math.min(...mid)).toBeLessThan(16);
        expect(Math.max(...mid) - Math.min(...mid)).toBeGreaterThan(6);
    });

    it('a feeling shows on the face when the mouth brings none; the mouth wins when it does', () => {
        const c = person(4);
        const cry = faceTracks(act({ posture: 'cry' }), 24, 12, seeded(1), c.face, null);
        expect(cry[cry.length - 1].emotion).toMatchObject({ id: 'crying' });
        const smile = faceTracks(
            act({ posture: 'cry', mouth: 'smile' }),
            24,
            12,
            seeded(1),
            c.face,
            null,
        );
        expect(smile[smile.length - 1].emotion).toMatchObject({ id: 'happy' });
        expect(postureDef('laugh').mouth).toBe('laugh');
        expect(postureDef('talk-hands').mouth).toBe('talk');
    });
});

describe('acting: fighting on one’s own', () => {
    it('shadow boxing: from the own pose into the guard, punches thrown, back to the own pose', () => {
        const c = person(4);
        const own = c.rig.pose;
        const all = frames(c, act({ posture: 'shadow-box', seconds: 5 })).map((m) => m.pose);
        expect(joint(all[0], 'upperArmL').x).toBeCloseTo(joint(own, 'upperArmL').x, 3);
        expect(joint(all[all.length - 1], 'upperArmL').x).toBeCloseTo(joint(own, 'upperArmL').x, 3);
        expect(all.some((p) => p.handShapeL === 'fist' && p.handShapeR === 'fist')).toBe(true);
        // a fist goes out far in front of the chest, more than once
        const reach = all.map((p) => {
            const q = posedOf(c, p);
            return Math.max(q.pos.handL[2], q.pos.handR[2]) - q.pos.chest[2];
        });
        const out = reach.filter((z, i) => z > 35 && reach[i - 1] <= 35).length;
        expect(out).toBeGreaterThanOrEqual(2);
    });

    it('kicks lift a leg high and stand back in the guard between them', () => {
        const c = person(4);
        const all = frames(c, act({ posture: 'kicks', seconds: 6 })).map((m) => m.pose);
        const knee = all.map((p) => {
            const q = posedOf(c, p);
            return Math.max(q.pos.lowerLegL[1], q.pos.lowerLegR[1]);
        });
        const high = knee.filter((y, i) => y > 60 && knee[i - 1] <= 60).length;
        expect(high).toBeGreaterThanOrEqual(2);
        expect(knee.filter((y) => y < 55).length).toBeGreaterThan(all.length / 3);
    });

    it('is the same every time for a person, and two people fight on their own timing', () => {
        const c = person(4);
        const a = act({ posture: 'dodge', seconds: 4 });
        const key = (m: Moved[]) => m.map((x) => joint(x.pose, 'spine1').x.toFixed(2)).join();
        expect(key(frames(c, a, { seed: 3 }))).toBe(key(frames(c, a, { seed: 3 })));
        expect(key(frames(c, a, { seed: 3 }))).not.toBe(key(frames(c, a, { seed: 4 })));
    });
});

describe('acting: the saved choice', () => {
    it('keeps "on the spot", leaves out the default (across)', () => {
        expect(parseActing(act({ across: false }))).toEqual(act({ across: false }));
        expect(parseActing(act({ across: true }))).toEqual(act());
        expect(parseActing({ ...act(), posture: 'moonwalk' })?.posture).toBe('breathe');
    });
});
