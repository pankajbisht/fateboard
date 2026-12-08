/**
 * Simple shapes draw straight, without Fabric's per-object bitmap cache (BUG-149). New shapes already did, but
 * the flag is not saved, so a reload or undo cached them again: 325 ms instead of 15 ms a frame at 1500
 * objects without a GPU. Paths keep Fabric's cache: complex ones gain from it.
 */
import { Circle, Ellipse, Line, Polygon, Polyline, Rect, Triangle } from 'fabric';

export function installShapeCaching() {
    for (const shape of [Rect, Circle, Ellipse, Triangle, Line, Polygon, Polyline])
        shape.ownDefaults = { ...shape.ownDefaults, objectCaching: false };
}
