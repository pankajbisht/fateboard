import { actCharacter, actPose, actTiming, hashId, skeletonOf } from '@/character/acting/act';
import { faceTracks, type FaceFrame } from '@/character/acting/face';
import {
    sequenceTrack,
    stepsSeconds,
    type ActingPlans,
    type Moment,
} from '@/character/acting/sequence';
import type { Moved } from '@/character/acting/gait';
import { travelOf } from '@/character/acting/travel';
import { ACTING_SECONDS, LONG_SECONDS, TRAVELS, type Acting } from '@/character/acting/types';
import { apply, rotY } from '@/character/rig/math';
import type { Character } from '@/character/schema/types';
import { applyCameraMove, type CameraMoveId } from '../camera/moves';
import { distanceOf, makeView, project, type P2, type View } from '../camera/projection';
import type { ClipFrame, FightClip } from '../combat/clip';
import { lookToward } from '../layout/lookAt';
import { rigWindDir } from '../render/renderActors';
import type { Scene, SceneActor } from '../schema/types';
import { seeded } from '../world/random';
import { soloFx } from './soloFx';

/**
 * An acting clip in a scene (docs/COMBAT_PACK.md §10; owner decision Q1: baked, cached drawings): one to five
 * characters breathe, blink, talk, wave, have their hair blown …, one scene per drawn frame in the same shape as a
 * fight clip, so baking (`scene/clips/bake.ts`), the page object, the timeline and the save path are shared. The
 * place is drawn once; every frame holds everyone (the ones not chosen stand still), so nobody vanishes and people
 * in front still cover the ones behind. Pure and seeded: the same recipe always bakes the same clip.
 */
export interface ActingOptions {
    /** at most this many drawings (memory on a 4 GB phone): longer clips are drawn at a lower frame rate */
    maxDrawings?: number;
    /** characters with their own list of actions (by actor id); the others do the clip's motion */
    plans?: ActingPlans;
    /** how the camera moves through the clip */
    camera?: CameraMoveId;
}

interface Track {
    /** the character as it starts: its head already turned toward whoever it looks at */
    start: Character;
    face: FaceFrame[];
    body: Moved[];
    /** where it has walked to by each frame, world cm from where it stood */
    went: [number, number][] | null;
    /** what each drawing is, for a character with its own list of actions */
    moments?: Moment[];
}

/** The scene with these actors and no single-exchange effects. */
function bare(scene: Scene, actors: SceneActor[]): Scene {
    const out: Scene = { ...scene, actors };
    delete out.fight;
    return out;
}

export function buildActingClip(
    scene: Scene,
    ids: string[],
    acting: Acting,
    o: ActingOptions = {},
): FightClip | null {
    const wanted = new Set(ids);
    const chosen = scene.actors.filter((a) => wanted.has(a.id));
    if (!chosen.length || chosen.length !== wanted.size) return null;
    // sequences make the clip as long as the longest of them
    const longest = Math.max(0, ...chosen.map((a) => stepsSeconds(o.plans?.[a.id] ?? [])));
    const seconds = Math.min(LONG_SECONDS, Math.max(ACTING_SECONDS.min, longest || acting.seconds));
    const { n, fps } = actTiming(seconds, o.maxDrawings);
    const timed = { ...acting, seconds };
    const byId = new Map(scene.actors.map((a) => [a.id, a]));
    const tracks = new Map<string, Track>();
    // walking, running …: across the scene the way each one faces, starting and stopping on its feet
    const across = TRAVELS.has(acting.posture) && acting.across !== false;
    chosen.forEach((actor, k) => {
        const target = actor.lookAt ? byId.get(actor.lookAt) : undefined;
        const start = target ? lookToward(actor, target) : actor.character;
        const turn = chosen.length > 1 ? { k, of: chosen.length } : null;
        const seed = hashId(actor.id) ^ scene.set.seed;
        const plan = o.plans?.[actor.id];
        if (plan?.length) {
            const t = sequenceTrack(start, timed, plan, n, seconds, seed);
            const went =
                t.went?.map(([x, z]) => {
                    const w = apply(rotY(actor.facing), [x, 0, z]);
                    return [w[0], w[2]] as [number, number];
                }) ?? null;
            tracks.set(actor.id, { start, face: t.face, body: t.body, went, moments: t.moments });
            return;
        }
        const face = faceTracks(timed, n, fps, seeded(seed), start.face, turn);
        const lag = (k * 0.37) % 1;
        const body = Array.from({ length: n }, (_, i) =>
            actPose(start, timed, { i, n, seconds, lag, seed, ramp: across }),
        );
        const went = across
            ? travelOf(skeletonOf(start.body), body).map(([x, z]) => {
                  const w = apply(rotY(actor.facing), [x, 0, z]);
                  return [w[0], w[2]] as [number, number];
              })
            : null;
        tracks.set(actor.id, { start, face, body, went });
    });
    // the hair blows the scene's way, on top of the scene's own wind (else withSceneWind would win)
    const base = scene.set.wind ?? 0;
    const frames: ClipFrame[] = [];
    const view = makeView(scene.camera, scene.frame.aspect);
    for (let i = 0; i < n; i++) {
        const effects: ((v: View) => ClipFrame['fx'])[] = [];
        const actors = scene.actors.map((a) => {
            const t = tracks.get(a.id);
            if (!t) return a;
            const now = t.moments?.[i] ?? { acting: timed, beat: { i, n, seconds } };
            const character = actCharacter(
                t.start,
                now.acting,
                t.face[i],
                now.beat,
                { base, dir: rigWindDir(scene.set.windDir ?? 0, a.facing) },
                t.body[i],
            );
            const [dx, dz] = t.went?.[i] ?? [0, 0];
            effects.push((v) => {
                const toFrame = (p: [number, number, number]): P2 | null => {
                    const w = apply(rotY(a.facing), p);
                    const q = project(v, [a.x + dx + w[0], w[1], a.z + dz + w[2]]);
                    return q && [q[0], q[1]];
                };
                const shapes = soloFx(a.character.body, now.acting, now.beat, toFrame, v.height);
                // keys stay unique with several fighters
                return shapes.map((s) => ({ ...s, key: `${s.key}-${a.id}` }));
            });
            // the look is baked into the head (lookToward), so the nod or glance goes on top of it
            return { ...a, x: a.x + dx, z: a.z + dz, lookAt: null, character };
        });
        const redraw = (v: View) => effects.flatMap((make) => make(v));
        frames.push({ scene: bare(scene, actors), fx: redraw(view), shake: [0, 0], redraw });
    }
    // the nearest anyone comes to the camera, less a body depth: set pieces nearer than that are drawn in front
    let near = Infinity;
    for (const f of frames)
        for (const x of f.scene.actors) near = Math.min(near, distanceOf(view, [x.x, 100, x.z]));
    near = Number.isFinite(near) ? near - 40 : 0;
    const clip = {
        base: bare(scene, []),
        frames,
        fps,
        hits: [],
        near,
        fullFrom: frames.length,
    };
    return applyCameraMove(clip, scene, o.camera);
}
