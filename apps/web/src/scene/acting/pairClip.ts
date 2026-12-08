import { hashId } from '@/character/acting/act';
import { faceTracks } from '@/character/acting/face';
import { posturePose } from '@/character/acting/posture';
import { DEFAULT_ACTING, type Acting } from '@/character/acting/types';
import { EASES } from '@/character/combat/ease';
import { blendPoses } from '@/character/rig/poseOps';
import type { Pose } from '@/character/schema/types';
import { seeded } from '@fateboard/core/random';
import { applyCameraMove } from '../camera/moves';
import { distanceOf, makeView } from '../camera/projection';
import type { ClipFrame, FightClip } from '../combat/clip';
import { PAIR_POSES } from '../layout/pairPoseDefs';
import { applyPairPose } from '../layout/pairPoses';
import type { Scene, SceneActor } from '../schema/types';
import { buildActingClip, type ActingOptions } from './clip';

/**
 * Two people doing something together (docs/COMBAT_PACK.md §10.4): every still pair pose as a clip (step in, meet,
 * hold, step back), and a conversation (they face each other and take turns talking). Pure and seeded.
 */
export const PAIR_ACTIONS: readonly { id: string; name: string }[] = [
    { id: 'conversation', name: 'Conversation (take turns)' },
    ...PAIR_POSES.map((p) => ({ id: p.id, name: p.name })),
];

export const PAIR_SECONDS = { min: 2, max: 8 } as const;
/** how far each one starts from where they meet (cm) */
const APART = 55;
/** the share of the clip spent coming in, and the share at which they let go */
const MEET = 0.35;
const LEAVE = 0.72;
/** the pairs whose joined hands move while they hold */
const PUMPS: Record<string, number> = { handshake: 7, 'fist-bump': 3 };

const clampSeconds = (s: number) => Math.min(PAIR_SECONDS.max, Math.max(PAIR_SECONDS.min, s));

function conversation(
    scene: Scene,
    ids: [string, string],
    seconds: number,
    o: ActingOptions,
): FightClip | null {
    const [a, b] = ids.map((id) => scene.actors.find((x) => x.id === id)!);
    const left = a.x <= b.x ? a.id : b.id;
    // turned to each other, a little toward the camera, and looking at one another
    const facing = (x: SceneActor): SceneActor =>
        x.id !== a.id && x.id !== b.id
            ? x
            : { ...x, facing: x.id === left ? 60 : 300, lookAt: x.id === a.id ? b.id : a.id };
    const acting: Acting = {
        ...DEFAULT_ACTING,
        posture: 'talk-hands',
        mouth: 'turns',
        seconds,
    };
    return buildActingClip({ ...scene, actors: scene.actors.map(facing) }, ids, acting, o);
}

export function buildPairClip(
    scene: Scene,
    aId: string,
    bId: string,
    action: string,
    seconds: number,
    o: ActingOptions = {},
): FightClip | null {
    const has = (id: string) => scene.actors.some((x) => x.id === id);
    if (aId === bId || !has(aId) || !has(bId)) return null;
    const time = clampSeconds(seconds);
    if (action === 'conversation') return conversation(scene, [aId, bId], time, o);
    const def = PAIR_POSES.find((p) => p.id === action);
    const met = def && applyPairPose(scene, aId, bId, action);
    if (!def || !met || met.scene === scene) return null;

    const n = Math.max(12, Math.min(o.maxDrawings ?? 72, Math.round(time * 12)));
    const mine = [aId, bId];
    const centre = met.scene.actors
        .filter((x) => mine.includes(x.id))
        .reduce((sum, x) => sum + x.x / 2, 0);
    const own = new Map(scene.actors.map((x) => [x.id, x.character.rig.pose]));
    const faces = new Map(
        met.scene.actors
            .filter((x) => mine.includes(x.id))
            .map((x) => [
                x.id,
                faceTracks(
                    { ...DEFAULT_ACTING, mouth: 'still', seconds: time },
                    n,
                    n / time,
                    seeded(hashId(x.id)),
                    x.character.face,
                    null,
                ),
            ]),
    );
    const base = (s: Scene, actors: SceneActor[]): Scene => {
        const out: Scene = { ...s, actors };
        delete out.fight;
        return out;
    };

    const frames: ClipFrame[] = [];
    for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        // 0 apart … 1 together
        const k = EASES.settle(
            u < MEET ? u / MEET : u > LEAVE ? Math.max(0, (1 - u) / (1 - LEAVE)) : 1,
        );
        const moving = u < MEET || u > LEAVE;
        const holding = moving ? 0 : (u - MEET) / (LEAVE - MEET);
        const actors = met.scene.actors.map((x): SceneActor => {
            const face = faces.get(x.id)?.[i];
            if (!face) return x;
            const away = (x.x < centre ? -1 : 1) * APART * (1 - k);
            let pose: Pose = blendPoses(own.get(x.id)!, x.character.rig.pose, k);
            // steps while closing in or leaving: the walk, strongest half way
            const step = moving ? Math.sin(Math.PI * k) : 0;
            if (step > 0.01) {
                const walk = posturePose(
                    'walk',
                    pose,
                    { i, n, seconds: time },
                    x.character.body,
                ).pose;
                const legs = blendPoses(pose, walk, step);
                // only the legs walk: the arms stay on their way to the contact
                pose = {
                    ...pose,
                    joints: {
                        ...pose.joints,
                        upperLegL: legs.joints.upperLegL,
                        lowerLegL: legs.joints.lowerLegL,
                        footL: legs.joints.footL,
                        upperLegR: legs.joints.upperLegR,
                        lowerLegR: legs.joints.lowerLegR,
                        footR: legs.joints.footR,
                    },
                };
            }
            const pump = (PUMPS[action] ?? 0) * Math.sin(holding * Math.PI * 6);
            if (pump) {
                const e = pose.joints.lowerArmR ?? { x: 0, y: 0, z: 0 };
                pose = { ...pose, joints: { ...pose.joints, lowerArmR: { ...e, x: e.x + pump } } };
            }
            return {
                ...x,
                x: x.x + away,
                character: {
                    ...x.character,
                    face: {
                        ...x.character.face,
                        blink: face.blink ?? x.character.face.blink,
                    },
                    rig: { pose: { ...pose, id: 'pair-clip', name: 'Pair clip' } },
                },
            };
        });
        frames.push({ scene: base(scene, actors), fx: [], shake: [0, 0] });
    }
    const view = makeView(scene.camera, scene.frame.aspect);
    let near = Infinity;
    for (const f of frames)
        for (const x of f.scene.actors) near = Math.min(near, distanceOf(view, [x.x, 100, x.z]));
    const clip = {
        base: base(scene, []),
        frames,
        fps: n / time,
        hits: [],
        near: Number.isFinite(near) ? near - 40 : 0,
        fullFrom: frames.length,
    };
    return applyCameraMove(clip, scene, o.camera);
}
