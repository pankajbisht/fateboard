/** An object's extra paints (lib/paintStack) as SVG: its own markup once per paint, the inner shadow as a filter. */
import * as fabric from 'fabric';
import { toRgba, type ShadowStyle } from '@/lib/fillStyle';
import type { PaintLayer, PaintStack } from '@/lib/paintStack';
import { fillerOf, isPercent, shown, svgStroke, withPaint, type Obj } from './paintStackShared';

let svgIds = 0;

const innerShadowSvg = (s: ShadowStyle, id: string) =>
    `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur in="SourceAlpha" stdDeviation="${s.blur / 2}"/>` +
    `<feOffset dx="${s.offsetX}" dy="${s.offsetY}" result="moved"/>` +
    `<feFlood flood-color="${toRgba(s.color, 1)}" flood-opacity="${s.opacity}"/>` +
    `<feComposite in2="moved" operator="out"/><feComposite in2="SourceAlpha" operator="in" result="inner"/>` +
    `<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="inner"/></feMerge></filter>\n`;

export type SvgOptions = {
    noStyle?: boolean;
    reviver?: fabric.TSVGReviver;
    withShadow?: boolean;
    additionalTransform?: string;
};

/** The object's own markup once per paint; the caller puts them in one `<g>` with its opacity and shadow. */
export function stackSvg(o: Obj, s: PaintStack, options: SvgOptions): string {
    const pass = (paint: Partial<Obj>, opacity = 1) =>
        withPaint(o, { ...paint, opacity, visible: true }, () => {
            const markup = o._toSVG(options.reviver);
            const at = markup.indexOf('COMMON_PARTS');
            const { additionalTransform: move } = options;
            if (at >= 0)
                markup[at] =
                    `style="${o.getSvgStyles(true)}" ` +
                    (o.strokeUniform ? 'vector-effect="non-scaling-stroke" ' : '') +
                    (move ? `transform="${move}" ` : '');
            return markup.join('');
        });
    const layer = (l: PaintLayer, paint: 'fill' | 'stroke', more: Partial<Obj>) => {
        const raw = fillerOf(l);
        const filler = paint === 'stroke' && isPercent(raw) ? svgStroke(raw, o) : raw;
        const defs = filler instanceof fabric.Gradient ? filler.toSVG(o) : '';
        return defs + pass({ ...more, [paint]: filler }, l.opacity);
    };
    const image = o instanceof fabric.FabricImage;
    const base = image ? {} : { stroke: null };
    const fillParts =
        pass(base) +
        (image
            ? ''
            : shown(s.fills)
                  .reverse()
                  .map((l) => layer(l, 'fill', base))
                  .join(''));
    const id = `INNERSHADOW_${++svgIds}`;
    const fills = s.inner
        ? `${innerShadowSvg(s.inner, id)}<g filter="url(#${id})">\n${fillParts}</g>\n`
        : fillParts;
    const strokes = image
        ? ''
        : shown(s.strokes)
              .reverse()
              .map((l) => layer(l, 'stroke', { fill: null, strokeWidth: l.width }))
              .join('') + (o.stroke && o.strokeWidth ? pass({ fill: null }) : '');
    return o.paintFirst === 'stroke' ? strokes + fills : fills + strokes;
}
