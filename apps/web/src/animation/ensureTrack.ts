import type { FabricObject } from 'fabric';
import { ensureAnimId, isTextObject, labelOf, readProps, type Track, type Tracks } from './engine';

/** The object's track in `tracks`, added (resting as the object looks now) when it has none. */
export function ensureTrack(tracks: Tracks, obj: FabricObject): Track {
    const id = ensureAnimId(obj);
    tracks[id] ??= {
        objectId: id,
        label: labelOf(obj),
        rest: readProps(obj),
        keyframes: [],
        ...(isTextObject(obj) ? { fullText: (obj as unknown as { text: string }).text } : {}),
    };
    return tracks[id];
}
