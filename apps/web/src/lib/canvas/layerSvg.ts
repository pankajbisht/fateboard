import type { FabricObject } from 'fabric';
import type { LayerBlend } from './docLayers';
import type { Step } from './layerPlan';

/**
 * SVG of the page's layers (layer compositor `_setSVGObjects`): leaves in render-plan order, a layer / folder
 * with opacity or a blend mode wrapped in a `<g>`. A clipped layer is masked by the alpha of its base layer
 * (BUG-231). `scope` keeps the ids of two layer lists (page and master) apart.
 */
export function writeLayerSvg(
    markup: string[],
    steps: Step[],
    buckets: Map<string, FabricObject[]>,
    write: (o: FabricObject) => void,
    scope = 'page',
) {
    const open = (opacity: number, blend: LayerBlend, more = '') =>
        markup.push(
            `<g opacity="${opacity}"${blend === 'normal' ? '' : ` style="mix-blend-mode: ${blend}"`}${more}>\n`,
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
                const base = `${scope}-base-${s.base}`;
                const mask = `${scope}-clip-${s.base}`;
                markup.push(`<g id="${base}">\n`);
                leaf(s.base);
                markup.push(
                    '</g>\n',
                    `<mask id="${mask}" style="mask-type: alpha" maskUnits="userSpaceOnUse" x="-100000" y="-100000" width="200000" height="200000"><use xlink:href="#${base}"/></mask>\n`,
                );
                for (const k of s.clipped) {
                    open(k.opacity, k.blend, ` mask="url(#${mask})"`);
                    leaf(k.id);
                    markup.push('</g>\n');
                }
                markup.push('</g>\n');
            }
        }
    };
    emit(steps);
}
