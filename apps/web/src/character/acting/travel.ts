import { solveFK, type Posed } from '@/character/rig/fk';
import { ground, heelOf } from '@/character/rig/grounding';
import { clampPose } from '@/character/rig/limits';
import type { V3 } from '@/character/rig/math';
import type { Skeleton } from '@/character/rig/skeleton';
import type { JointId } from '@/character/schema/types';
import type { Moved } from './gait';

/**
 * How far a walker has gone over the floor by each frame (docs/COMBAT_PACK.md §10), in its own rig (x = its left,
 * z = ahead, cm): the body moves as much as the planted foot moves back under it, so the foot never slides. Of
 * heel and toe, the one lower on the floor is the one rolled over. In the air (a runner between strides) the body
 * keeps going at the speed it left with, easing into the speed it lands with. Never backwards: while the stride
 * grows or shrinks under a planted foot (setting off, stopping) the foot gives a centimetre instead.
 */
export function travelOf(skel: Skeleton, frames: Moved[]): [number, number][] {
    const posed: Posed[] = frames.map((m) => {
        const p = clampPose(m.pose);
        return ground(skel, solveFK(skel, p), p.ground);
    });
    const steps: ([number, number] | null)[] = [[0, 0]];
    for (let i = 1; i < frames.length; i++) {
        const s = frames[i].foot;
        if (!s) {
            steps.push(null);
            continue;
        }
        const heel = (p: Posed): V3 => heelOf(skel, p, s);
        const toe = (p: Posed): V3 => p.pos[`toe${s}` as JointId];
        const on = heel(posed[i])[1] <= toe(posed[i])[1] ? heel : toe;
        const a = on(posed[i - 1]);
        const b = on(posed[i]);
        steps.push([a[0] - b[0], Math.max(0, a[2] - b[2])]);
    }
    // fill the flights between the steps on either side
    for (let i = 1; i < steps.length; i++) {
        if (steps[i]) continue;
        let j = i;
        while (j < steps.length && !steps[j]) j++;
        const before = steps[i - 1] ?? [0, 0];
        const after = steps[j] ?? before;
        for (let k = i; k < j; k++) {
            const t = (k - i + 1) / (j - i + 1);
            steps[k] = [
                before[0] + (after[0] - before[0]) * t,
                before[1] + (after[1] - before[1]) * t,
            ];
        }
        i = j;
    }
    let x = 0;
    let z = 0;
    return steps.map((s) => {
        x += s?.[0] ?? 0;
        z += s?.[1] ?? 0;
        return [x, z];
    });
}
