import { LIMB_ENDS, type LimbEnd } from '../rig/limbDrag';
import { solveFK } from '../rig/fk';
import { ground } from '../rig/grounding';
import { clampPose } from '../rig/limits';
import { apply, sub, transpose, type V3 } from '../rig/math';
import { ageing, buildSkeleton } from '../rig/skeleton';
import type { Character, CharacterCamera } from '../schema/types';
import { project, viewMatrix } from './camera';
import { withPosture } from './renderCharacter';

/**
 * The studio's drag handles on the hands and feet (pro animation phase 5): where `renderCharacter` draws them, in
 * the stage's SVG units, and the way back from a point on the stage to a world point the limb solver can reach.
 */
export interface EndHandle {
    end: LimbEnd;
    x: number;
    y: number;
    /** + = nearer the viewer */
    depth: number;
}

export interface HandleView {
    handles: EndHandle[];
    /** how far grounding moved the body (world cm): drawn = solved + shift */
    shift: V3;
}

/** The same pose and grounding `renderCharacter` uses, so the handles sit on the drawn hands and feet. */
export function poseHandles(c: Character, camera: CharacterCamera): HandleView {
    const skel = buildSkeleton(c.body);
    const old = c.body.overridden.includes('posture') ? 0 : ageing(c.body.age);
    const pose = clampPose(withPosture(c.rig.pose, old));
    const raw = solveFK(skel, pose);
    const drawn = ground(skel, raw, pose.ground);
    const view = viewMatrix(camera);
    return {
        handles: LIMB_ENDS.map((end) => {
            const [x, y, depth] = project(view, drawn.pos[end]);
            return { end, x, y, depth };
        }),
        shift: sub(drawn.pos.pelvis, raw.pos.pelvis),
    };
}

/** The world point (before grounding) drawn at stage point (`x`, `y`) at `depth`: the camera only turns. */
export function stageToWorld(
    camera: CharacterCamera,
    view: HandleView,
    x: number,
    y: number,
    depth: number,
): V3 {
    return sub(apply(transpose(viewMatrix(camera)), [x, -y, depth]), view.shift);
}
