/**
 * The master page under a page: its objects, with its own layers so opacity, blend modes and clipping hold
 * (BUG-235). Without layers the objects are one plain layer.
 */
import type { FabricObject } from 'fabric';
import { leafOrder, resolveLayerId, type DocLayer } from './docLayers';
import { planLayers, type Step } from './layerPlan';

export type Underlay = FabricObject[] & { layers?: DocLayer[] };

export function underlayPlan(objects: Underlay): {
    steps: Step[];
    buckets: Map<string, FabricObject[]>;
} {
    const { layers } = objects;
    if (!layers?.length)
        return { steps: [{ kind: 'leaf', id: '' }], buckets: new Map([['', objects]]) };
    const bottom = leafOrder(layers)[0] ?? '';
    const buckets = new Map<string, FabricObject[]>();
    for (const o of objects) {
        const id = resolveLayerId(o, layers, bottom);
        buckets.set(id, [...(buckets.get(id) ?? []), o]);
    }
    return { steps: planLayers(layers), buckets };
}
