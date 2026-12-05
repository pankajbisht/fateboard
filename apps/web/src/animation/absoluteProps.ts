import * as fabric from 'fabric';
import {
    getAnimId,
    isShownAnimated,
    isTextObject,
    readProps,
    usedProps,
    type FullProps,
    type Track,
    type Tracks,
} from './engine';

/** Rest props of an object in canvas coordinates, also inside a multi-selection (BUG-142). */
export function absoluteProps(obj: fabric.FabricObject): FullProps {
    const live = readProps(obj);
    if (!obj.group) return live;
    // children of an ActiveSelection hold group-relative values: decompose the full matrix onto a
    // stand-in with the same box so left / top follow the object's own origin
    const ghost = new fabric.Rect({
        width: obj.width,
        height: obj.height,
        strokeWidth: obj.strokeWidth,
        strokeUniform: obj.strokeUniform,
        originX: obj.originX,
        originY: obj.originY,
    });
    fabric.util.applyTransformToObject(ghost, obj.calcTransformMatrix());
    const abs = readProps(ghost);
    return { ...live, ...abs, fill: live.fill, stroke: live.stroke, opacity: live.opacity };
}

/**
 * Tracks with the object's rest state brought up to date after an edit made outside the animation (BUG-011),
 * or null when nothing changed. Shown at rest, what you see is the rest state; shown animated, only the props
 * its track does not animate are.
 */
export function refreshedRest(obj: fabric.FabricObject, tracks: Tracks): Tracks | null {
    const id = getAnimId(obj);
    const tr = id ? tracks[id] : undefined;
    if (!tr) return null;
    const live = absoluteProps(obj);
    let rest: Track['rest'];
    let fullText = tr.fullText;
    if (!isShownAnimated(obj)) {
        // shown at rest: what you see IS the rest state
        rest = live;
        if (isTextObject(obj)) fullText = (obj as unknown as { text: string }).text;
    } else {
        // shown animated: only the props this track does not animate are rest values
        const animated = new Set<string>(usedProps(tr));
        rest = { ...tr.rest };
        for (const [k, v] of Object.entries(live)) {
            if (!animated.has(k)) (rest as Record<string, unknown>)[k] = v;
        }
    }
    if (JSON.stringify(rest) === JSON.stringify(tr.rest) && fullText === tr.fullText) return null;
    return {
        ...tracks,
        [tr.objectId]: { ...tr, rest, ...(fullText !== undefined ? { fullText } : {}) },
    };
}
