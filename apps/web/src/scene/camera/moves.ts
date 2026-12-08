import type { Scene, SceneCamera, V3 } from '../schema/types';
import type { FightClip } from '../combat/clip';
import { dollyBy, orbitBy, panBy, targetOf } from './control';
import { cameraRotation, makeView } from './projection';
import { apply } from '@/character/rig/math';

/**
 * Camera moves inside a clip (docs/CHARACTER_STUDIO.md §11): the camera the scene was framed with pushes in, pulls
 * out, circles, follows the people who move, or cuts closer on each impact. A moving camera draws every frame whole.
 */
export const CAMERA_MOVES = [
    { id: 'push-in', name: 'Push in' },
    { id: 'pull-out', name: 'Pull out' },
    { id: 'circle', name: 'Circle round' },
    { id: 'follow', name: 'Follow them' },
    { id: 'impacts', name: 'Close in on each hit' },
] as const;
export type CameraMoveId = (typeof CAMERA_MOVES)[number]['id'];

export const readMove = (v: unknown): CameraMoveId | undefined =>
    CAMERA_MOVES.find((m) => m.id === v)?.id;

const smooth = (t: number) => t * t * (3 - 2 * t);
const CLOSE = 0.7;
const CIRCLE = 70;
/** drawings before and after an impact that are seen closer */
const BEFORE = 2;
const AFTER = 5;

/** The camera of every frame. `moving` = the middle of the people who act, per frame. */
export function moveCameras(
    move: CameraMoveId,
    scene: Scene,
    moving: readonly V3[],
    hits: readonly number[],
): SceneCamera[] {
    const target = targetOf(scene);
    // coming closer aims at the upper body, so heads stay in the picture
    const upper: V3 = [target[0], target[1] * 1.5, target[2]];
    const n = moving.length;
    // the follow eases after them instead of copying every step
    let at = moving[0];
    return moving.map((centre, i) => {
        const u = n > 1 ? i / (n - 1) : 0;
        const cam = scene.camera;
        if (move === 'push-in') return dollyBy(cam, upper, 1 - (1 - CLOSE) * smooth(u));
        if (move === 'pull-out') return dollyBy(cam, upper, CLOSE + (1 - CLOSE) * smooth(u));
        if (move === 'circle') return orbitBy(cam, target, CIRCLE * (smooth(u) - 0.5), 0);
        if (move === 'impacts')
            return hits.some((h) => i >= h - BEFORE && i <= h + AFTER)
                ? dollyBy(cam, [centre[0], upper[1], centre[2]], CLOSE)
                : cam;
        at = [at[0] + (centre[0] - at[0]) * 0.25, 0, at[2] + (centre[2] - at[2]) * 0.25];
        // how far they have gone, as the camera sees it (right and down, in the camera's own axes)
        const seen = apply(cameraRotation(cam), [at[0] - moving[0][0], 0, at[2] - moving[0][2]]);
        const view = makeView(cam, scene.frame.aspect);
        const depth = Math.hypot(cam.position[0] - target[0], cam.position[2] - target[2]);
        const span =
            cam.lens.kind === 'orthographic' ? cam.lens.heightCm : (depth * view.height) / view.k;
        return panBy(cam, target, -seen[0] / Math.max(1, span), 0);
    });
}

const middle = (xs: { x: number; z: number }[]): V3 => {
    if (!xs.length) return [0, 0, 0];
    const sum = xs.reduce((s, a) => [s[0] + a.x, s[1] + a.z], [0, 0]);
    return [sum[0] / xs.length, 0, sum[1] / xs.length];
};

/**
 * The clip seen through a moving camera. Every frame holds the whole scene and is drawn whole; effects are made
 * again for each frame's camera (`redraw`), and the camera shake stays.
 */
export function applyCameraMove(
    clip: FightClip,
    scene: Scene,
    move: CameraMoveId | undefined,
): FightClip {
    if (!move || !clip.frames.length) return clip;
    const still = clip.base.actors;
    // the ones who go somewhere; when nobody does, everyone the frames hold
    const first = new Map(clip.frames[0].scene.actors.map((a) => [a.id, a]));
    const walkers = new Set(
        clip.frames.flatMap((f) =>
            f.scene.actors
                .filter((a) => {
                    const from = first.get(a.id);
                    return from && Math.hypot(a.x - from.x, a.z - from.z) > 20;
                })
                .map((a) => a.id),
        ),
    );
    const moving = clip.frames.map((f) =>
        middle(f.scene.actors.filter((a) => !walkers.size || walkers.has(a.id))),
    );
    const cameras = moveCameras(move, scene, moving, clip.hits);
    const frames = clip.frames.map((f, i) => {
        const camera = cameras[i];
        const actors = [
            ...still.filter((s) => !f.scene.actors.some((a) => a.id === s.id)),
            ...f.scene.actors,
        ];
        return {
            ...f,
            scene: { ...f.scene, actors, camera },
            full: true,
            fx: f.redraw?.(makeView(camera, scene.frame.aspect)) ?? f.fx,
        };
    });
    return { ...clip, frames, fullFrom: 0 };
}
