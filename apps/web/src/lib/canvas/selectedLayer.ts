/**
 * The one layer a selection points at, which becomes the active layer. Comic panel frames do not count:
 * picking one must not send the next stroke to "Panel borders" (BUG-236).
 */
export function selectedLayer<T extends object>(
    objs: T[],
    leafOf: (o: T) => string,
): string | undefined {
    const ids = new Set(objs.filter((o) => !('comicPanel' in o)).map(leafOf));
    return ids.size === 1 ? [...ids][0] : undefined;
}
