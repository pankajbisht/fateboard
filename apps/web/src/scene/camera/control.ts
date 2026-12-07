import { buildSkeleton } from '@/character/rig/skeleton';
import { apply, transpose } from '@/character/rig/math';
import { ENVIRONMENTS } from '../sets/registry';
import type { Scene, SceneCamera, V3 } from '../schema/types';
import { cameraRotation } from './projection';
import { fitActors, viewCtx } from './views';

/**
 * Moving the camera by hand (docs/CHARACTER_STUDIO.md §11): round the people, closer or further, and sideways.
 * Every move is around a target (the middle of the cast at chest height), which keeps its place on screen while the
 * camera turns or comes closer, so nobody slides out of the picture. Pure.
 */
export const PITCH = { min: -20, max: 85 } as const;
const DISTANCE = { min: 60, max: 6000 } as const;
const ORTHO = { min: 80, max: 5000 } as const;
const MIN_HEIGHT = 5;

/** The middle of the characters (of the stage when there are none) at about chest height. */
export function targetOf(scene: Scene): V3 {
    const a = scene.actors;
    if (!a.length) {
        const stage = ENVIRONMENTS.get(scene.set.environment).stage;
        return [stage.x, 95, stage.z];
    }
    const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
    const tallest = Math.max(...a.map((x) => buildSkeleton(x.character.body).height));
    return [mid(a.map((x) => x.x)), tallest * 0.55, mid(a.map((x) => x.z))];
}

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const aboveFloor = (p: V3): V3 => [p[0], Math.max(MIN_HEIGHT, p[1]), p[2]];
export const distanceTo = (cam: SceneCamera, target: V3) =>
    Math.hypot(...minus(cam.position, target));

/** Turn `yaw` degrees round the target and tilt `pitch` degrees over it. */
export function orbitBy(cam: SceneCamera, target: V3, yaw: number, pitch: number): SceneCamera {
    const next = {
        ...cam,
        yaw: (((cam.yaw + yaw) % 360) + 360) % 360,
        pitch: Math.min(PITCH.max, Math.max(Math.min(PITCH.min, cam.pitch), cam.pitch + pitch)),
    };
    // the target stays where it was as the camera sees it
    const seen = apply(cameraRotation(cam), minus(cam.position, target));
    const position = plus(target, apply(transpose(cameraRotation(next)), seen));
    return { ...next, position: aboveFloor(position) };
}

/** `factor` < 1 comes closer, > 1 steps back (a flat lens zooms). */
export function dollyBy(cam: SceneCamera, target: V3, factor: number): SceneCamera {
    if (cam.lens.kind === 'orthographic') {
        const heightCm = Math.min(ORTHO.max, Math.max(ORTHO.min, cam.lens.heightCm * factor));
        return { ...cam, lens: { kind: 'orthographic', heightCm } };
    }
    const d = distanceTo(cam, target);
    if (d < 1) return cam;
    const k = Math.min(DISTANCE.max, Math.max(DISTANCE.min, d * factor)) / d;
    const off = minus(cam.position, target);
    return { ...cam, position: aboveFloor(plus(target, [off[0] * k, off[1] * k, off[2] * k])) };
}

/** Slide the camera so the picture moves `right` and `down` (fractions of the frame height). */
export function panBy(cam: SceneCamera, target: V3, right: number, down: number): SceneCamera {
    // how many cm the frame height spans at the target
    const span =
        cam.lens.kind === 'orthographic'
            ? cam.lens.heightCm
            : (distanceTo(cam, target) * 36 * 9) / 16 / cam.lens.focalMm;
    const move = apply(transpose(cameraRotation(cam)), [-right * span, down * span, 0]);
    return { ...cam, position: aboveFloor(plus(cam.position, move)) };
}

/** From the same side, far enough that everyone is in the picture and centred. */
export function frameEveryone(scene: Scene): SceneCamera {
    const target = targetOf(scene);
    const cam = scene.camera;
    // look straight at the middle, near enough that the fit only has to step back
    const back = apply(transpose(cameraRotation(cam)), [0, 0, 250]);
    const aimed = { ...cam, roll: 0, position: aboveFloor(plus(target, back)) };
    const stage = ENVIRONMENTS.get(scene.set.environment).stage;
    return fitActors(aimed, viewCtx(scene, null, stage));
}
