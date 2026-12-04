import type { V3 } from '../rig/math';
import type { Skeleton } from '../rig/skeleton';
import { mangaLook } from './mangaVariants';
import { ring, type Ctx } from './parts';

/** The two rings of the manga shoulder line, shared by the torso (mangaTorso.ts) and the sleeve head over it. */

/** The slope of the trapezius: it runs out toward the top of the arm, no higher than the neck base. */
export function mangaSlopeRing(ctx: Ctx, skel: Skeleton, fit: number): V3[] {
    const z = skel.size;
    const t = skel.offset.spine2[1] / 0.26; // torso length
    const look = mangaLook().sleeve;
    const outer = z.shoulderW * 0.46 + z.upperArm * 1.12;
    const neckBase = z.neck * 1.45;
    return ring(
        ctx,
        'chest',
        t * (0.29 - look.slopeDrop),
        neckBase + (outer - neckBase) * look.slopeReach,
        z.chestDepth * 0.5 * 0.6 * fit,
        10,
    );
}

/**
 * The ring at the point of the shoulder, where the slope of the trapezius turns down into the arm. The manga sleeve
 * (mangaSleeveCap.ts) takes its outer half into its head: the arm joint is lower than this ring, so a sleeve round the
 * joint alone left the torso's shoulder sticking out above it like a pad.
 */
export function mangaShoulderRing(ctx: Ctx, skel: Skeleton, fit: number): V3[] {
    const z = skel.size;
    const t = skel.offset.spine2[1] / 0.26; // torso length
    const outer = z.shoulderW * 0.46 + z.upperArm * 1.12;
    return ring(ctx, 'chest', t * 0.18, outer * 0.88, z.chestDepth * 0.5 * 0.68 * fit, 12);
}
