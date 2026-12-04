/**
 * Editing inside a group (Figma, Illustrator's isolation mode): the group stays a group, so undo, autosave and page
 * switches never see it taken apart; Fabric's interactive groups let its parts be picked. These helpers make the
 * selection tools work on a part, whose own left / top are the group's, not the page's.
 */
import { Group, Point, util, type Canvas, type FabricObject } from 'fabric';
import { isGroup } from './arrange';

type Part = FabricObject & {
    isTextShape?: boolean;
    customType?: string;
    _locked?: boolean;
} & Record<string, unknown>;

/** Groups with their own editor, or drawn from a recipe that would not survive a change by hand. */
const OWN_EDITOR = ['tableData', 'characterData', 'sceneData', 'propData', 'fightClip'];

export const canEnterGroup = (o: unknown): o is Group => {
    const g = o as Part | null | undefined;
    return (
        isGroup(g) &&
        !(g as Part).isTextShape &&
        !(g as Part).customType &&
        !(g as Part)._locked &&
        !OWN_EDITOR.some((k) => !!(g as Part)[k])
    );
};

/** The group an object is a part of; a multi-selection is not one. */
export const groupOf = (o: FabricObject | null | undefined): Group | null =>
    isGroup(o?.group) ? (o.group as Group) : null;

/** The part under a page point, topmost first. */
export function partAt(group: Group, point: Point): FabricObject | null {
    const parts = group.getObjects();
    for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i]!;
        if (!part.visible || part.excludeFromExport) continue;
        part.setCoords();
        if (part.containsPoint(point)) return part;
    }
    return null;
}

/** Makes a clone of a part stand on the page where the part is seen (copy out of a group). */
export function cloneToPage(part: FabricObject, clone: FabricObject): FabricObject {
    if (groupOf(part)) util.applyTransformToObject(clone, part.calcTransformMatrix());
    return clone;
}

/** The group's box and caches after a part changed. */
export function refitParts(group: Group): void {
    for (let g: Group | null = group; g; g = groupOf(g)) {
        g.triggerLayout();
        g.set('dirty', true);
        g.setCoords();
    }
}

/** Duplicates the selected part inside its group, one above it; null when no part is selected. */
export async function duplicatePart(
    canvas: Canvas,
    props: string[],
    freshen: (copy: FabricObject) => void,
): Promise<FabricObject[] | null> {
    const part = canvas.getActiveObject();
    const group = groupOf(part);
    if (!part || !group) return null;
    const copy = await part.clone(props);
    freshen(copy);
    cloneToPage(part, copy);
    group.insertAt(group.getObjects().indexOf(part) + 1, copy); // takes page coordinates
    refitParts(group);
    canvas.setActiveObject(copy);
    return [copy];
}

export type Order = 'forward' | 'backward' | 'front' | 'back';

/** Moves the selected part in its group's stacking order; false when no part is selected. */
export function orderPart(canvas: Canvas | null | undefined, order: Order): boolean {
    const part = canvas?.getActiveObject();
    const group = groupOf(part);
    if (!part || !group) return false;
    const [now, last] = [group.getObjects().indexOf(part), group.size() - 1];
    const to = {
        forward: Math.min(now + 1, last),
        backward: Math.max(now - 1, 0),
        front: last,
        back: 0,
    };
    group.moveObjectTo(part, to[order]);
    group.set('dirty', true);
    return true;
}
