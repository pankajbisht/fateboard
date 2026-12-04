/** Component JSON as a live Fabric object (lib/components/componentModel). */
import { Group, util, type FabricObject } from 'fabric';
import { CUSTOM_PROPS } from '@/lib/serialization';
import { applyAutoLayout } from '@/lib/canvas/autoLayout';
import { canEnterGroup } from '@/lib/canvas/groupEdit';
import type { Json } from './componentModel';

export const toJson = (o: FabricObject): Json =>
    o.toObject([...CUSTOM_PROPS] as never) as unknown as Json;

/** A changed text is wider or narrower than the saved box: groups are measured again, inner ones first. */
function remeasure(o: FabricObject): void {
    if (!(o instanceof Group) || !canEnterGroup(o)) return; // tables, text shapes… measure themselves
    o.getObjects().forEach(remeasure);
    if (!applyAutoLayout(o)) o.triggerLayout();
}

export async function buildObject(json: Json): Promise<FabricObject | null> {
    const [o] = await util.enlivenObjects<FabricObject>([JSON.parse(JSON.stringify(json))]);
    if (!o) return null;
    remeasure(o);
    o.setCoords();
    return o;
}

/** The object `next` describes, with its top left corner where `from` has it (a new size grows right and down). */
export async function rebuildAt(
    from: Json | FabricObject,
    next: Json,
): Promise<FabricObject | null> {
    const old = typeof from.toObject === 'function' ? (from as FabricObject) : null;
    const [was, now] = await Promise.all([old ?? buildObject(from as Json), buildObject(next)]);
    if (was && now) {
        now.setPositionByOrigin(was.getPointByOrigin('left', 'top'), 'left', 'top');
        now.setCoords();
    }
    return now;
}
