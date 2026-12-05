import type { FabricObject } from 'fabric';
import type { LayerBlend } from './docLayers';
import type { Step } from './layerPlan';

/**
 * SVG of the page's layers (layer compositor `_setSVGObjects`): leaves in render-plan order, a layer / folder
 * with opacity or a blend mode wrapped in a `<g>`. Clipping is not exported to SVG (the clipped layer is written
 * whole; BUG-231).
 */
export function writeLayerSvg(
    markup: string[],
    steps: Step[],
    buckets: Map<string, FabricObject[]>,
    write: (o: FabricObject) => void,
) {
    const open = (opacity: number, blend: LayerBlend) =>
        markup.push(
            `<g opacity="${opacity}"${blend === 'normal' ? '' : ` style="mix-blend-mode: ${blend}"`}>\n`,
        );
    const leaf = (id: string) => {
        for (const o of buckets.get(id) ?? []) write(o);
    };
    const emit = (list: Step[]) => {
        for (const s of list) {
            if (s.kind === 'leaf') leaf(s.id);
            else if (s.kind === 'group') {
                open(s.opacity, s.blend);
                emit(s.steps);
                markup.push('</g>\n');
            } else {
                open(s.opacity, s.blend);
                leaf(s.base);
                for (const k of s.clipped) {
                    open(k.opacity, k.blend);
                    leaf(k.id);
                    markup.push('</g>\n');
                }
                markup.push('</g>\n');
            }
        }
    };
    emit(steps);
}
