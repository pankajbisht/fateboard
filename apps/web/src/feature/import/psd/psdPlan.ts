/**
 * A Photoshop file as a board page (pure): which layers it gets, which pictures belong on them, and what cannot be kept.
 * Photoshop's layer list and the board's are both bottom first. Sizes are checked before anything is decoded: a small
 * file can claim huge layers (ag-psd README, "unsafe user-provided data").
 */
import { LAYER_BLENDS, makeLayer, type DocLayer, type LayerBlend } from '@/lib/canvas/docLayers';

/** The part of ag-psd's `Layer` used here. */
export interface PsdLayer {
    name?: string;
    left?: number;
    top?: number;
    right?: number;
    bottom?: number;
    blendMode?: string;
    opacity?: number;
    hidden?: boolean;
    clipping?: boolean;
    opened?: boolean;
    children?: PsdLayer[];
    text?: unknown;
    effects?: { disabled?: boolean } & Record<string, unknown>;
    adjustment?: unknown;
    mask?: PsdMask;
}
export interface PsdMask {
    left?: number;
    top?: number;
    right?: number;
    bottom?: number;
    defaultColor?: number;
    disabled?: boolean;
}
export interface PsdHead {
    width: number;
    height: number;
    bitsPerChannel?: number;
    children?: PsdLayer[];
}

export const PSD_LIMITS = { side: 10000, layers: 200, pixels: 400e6 };

export interface PsdPlan {
    docLayers: DocLayer[];
    /** Bottom first. */
    pictures: { layer: PsdLayer; layerId: string; name: string }[];
    /** Said in the toast afterwards. */
    lost: string[];
}

export const sizeOf = (b: { left?: number; top?: number; right?: number; bottom?: number }) => ({
    w: (b.right ?? 0) - (b.left ?? 0),
    h: (b.bottom ?? 0) - (b.top ?? 0),
});

/** Photoshop's name for the board's blend mode; null when the board has no such mode. */
export function blendOf(mode: string | undefined): LayerBlend | null {
    const name = (mode ?? 'normal').replace(/ /g, '-');
    if (name === 'pass-through') return 'normal';
    return LAYER_BLENDS.includes(name as LayerBlend) ? (name as LayerBlend) : null;
}

/** Why a file cannot be opened; null = it can. */
export function psdProblem(psd: PsdHead): string | null {
    const { side, layers, pixels } = PSD_LIMITS;
    if (!(psd.width > 0 && psd.height > 0)) return 'The file has no picture size.';
    if (psd.width > side || psd.height > side)
        return `The picture is ${psd.width} × ${psd.height} px. Pages go up to ${side} px a side.`;
    if ((psd.bitsPerChannel ?? 8) > 8)
        return 'Only 8-bit files can be opened. In Photoshop: Image › Mode › 8 Bits/Channel.';
    let [count, total] = [0, 0];
    const check = (list: PsdLayer[]): string | null => {
        for (const l of list) {
            if (++count > layers) return `The file has more than ${layers} layers.`;
            for (const box of [l, l.mask]) {
                if (!box) continue;
                const { w, h } = sizeOf(box);
                if (w > side || h > side) return `A layer is larger than ${side} px.`;
                total += Math.max(0, w) * Math.max(0, h);
            }
            if (total > pixels) return 'The layers of this file are too large together.';
            const inner = l.children && check(l.children);
            if (inner) return inner;
        }
        return null;
    };
    return check(psd.children ?? []);
}

const has = (o: object | undefined) =>
    !!o && Object.entries(o).some(([k, v]) => k !== 'disabled' && k !== 'scale' && v !== undefined);

export function planPsd(psd: PsdHead): PsdPlan {
    const docLayers: DocLayer[] = [];
    const pictures: PsdPlan['pictures'] = [];
    const count = { blend: 0, effects: 0, adjustment: 0 };
    const walk = (list: PsdLayer[], parentId: string | null) => {
        for (const l of list) {
            const { w, h } = sizeOf(l);
            const empty = !l.children && !(w > 0 && h > 0);
            if (l.adjustment) count.adjustment++;
            if (l.adjustment || empty) continue;
            const blend = blendOf(l.blendMode);
            if (!blend) count.blend++;
            if (has(l.effects) && !l.effects?.disabled) count.effects++;
            const layer = makeLayer({
                name: (l.name ?? '').slice(0, 120) || 'Layer',
                kind: l.children ? 'folder' : 'layer',
                parentId,
                visible: !l.hidden,
                opacity: Math.min(1, Math.max(0, l.opacity ?? 1)),
                blend: blend ?? 'normal',
                clip: !!l.clipping && !l.children,
                collapsed: !!l.children && l.opened === false,
            });
            docLayers.push(layer);
            if (l.children) walk(l.children, layer.id);
            else pictures.push({ layer: l, layerId: layer.id, name: layer.name });
        }
    };
    walk(psd.children ?? [], null);
    const some = (n: number, one: string, many: string) =>
        n ? [`${n} ${n === 1 ? one : many}`] : [];
    return {
        docLayers,
        pictures,
        lost: [
            ...some(count.effects, 'layer with effects', 'layers with effects'),
            ...some(count.adjustment, 'adjustment layer', 'adjustment layers'),
            ...some(count.blend, 'blend mode shown as Normal', 'blend modes shown as Normal'),
        ],
    };
}

/** Multiplies a layer's alpha by its mask (both RGBA; a mask is gray). Outside the mask its default color counts. */
export function applyMask(
    layer: { data: Uint8ClampedArray; width: number; height: number; left: number; top: number },
    mask: { data: ArrayLike<number>; width: number; height: number; left: number; top: number },
    defaultColor: number,
): void {
    for (let y = 0; y < layer.height; y++)
        for (let x = 0; x < layer.width; x++) {
            const mx = x + layer.left - mask.left;
            const my = y + layer.top - mask.top;
            const inside = mx >= 0 && my >= 0 && mx < mask.width && my < mask.height;
            const shade = inside ? mask.data[(my * mask.width + mx) * 4]! : defaultColor;
            const at = (y * layer.width + x) * 4 + 3;
            layer.data[at] = Math.round((layer.data[at]! * shade) / 255);
        }
}
