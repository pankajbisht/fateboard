import type { Canvas, FabricObject, TMat2D } from 'fabric';
import { getAnimId, uid } from '../engine';
import { inv, mul, rigOf } from './rigModel';

/**
 * Copies of rig bones (duplicate, paste, clone keep every saved prop, `animId` included): each copy gets its own
 * bone id, and a copy whose parent was copied with it hangs from that copy, bound where it is (a duplicated leg
 * is a second leg). A copy of a lone bone still hangs from the original's parent.
 */
type Bone = FabricObject & { animId?: string };

/** True when `o` is a bone that shares its id with another object on the board (it is a copy). */
function isBoneCopy(canvas: Canvas, o: FabricObject): boolean {
    const id = getAnimId(o);
    if (!id) return false;
    const objs = canvas.getObjects();
    const twin = objs.some((x) => x !== o && getAnimId(x) === id);
    return twin && (!!rigOf(o) || objs.some((x) => rigOf(x)?.parent === id));
}

/** Watches the board for bone copies; `skip` is true while a page or an undo step is being loaded. */
export function bindRigCopies(canvas: Canvas, skip: () => boolean): () => void {
    let batch: Bone[] = [];
    const settle = () => {
        const copies = batch.filter((o) => o.canvas === canvas && isBoneCopy(canvas, o));
        batch = [];
        if (!copies.length) return;
        // old id → the copy now carrying a new one, and the original it was made from
        const renamed = new Map<string, { copy: Bone; original?: FabricObject }>();
        for (const o of copies) {
            const old = o.animId!;
            const original = canvas.getObjects().find((x) => x !== o && getAnimId(x) === old);
            o.animId = uid();
            renamed.set(old, { copy: o, original });
        }
        for (const o of copies) {
            const rig = rigOf(o);
            const moved = rig?.parent ? renamed.get(rig.parent) : undefined;
            if (!rig || !moved?.original) continue;
            const shift = mul(
                moved.copy.calcTransformMatrix(),
                inv(moved.original.calcTransformMatrix()),
            );
            const bind: TMat2D | undefined = rig.bind ? mul(shift, rig.bind) : undefined;
            o.set(
                'rig' as keyof FabricObject,
                {
                    ...rig,
                    parent: moved.copy.animId,
                    ...(bind ? { bind } : {}),
                } as never,
            );
        }
    };
    const onAdded = (e: { target: FabricObject }) => {
        if (skip() || !getAnimId(e.target)) return;
        if (!batch.length) queueMicrotask(settle); // after the whole paste / duplicate is on the board
        batch.push(e.target as Bone);
    };
    return canvas.on('object:added', onAdded);
}
