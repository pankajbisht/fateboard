/** Colors and gradients of the vector PDF. */
import { Color } from 'fabric';
import { num } from './pdfDoc';
import type { M } from './matrix';

export type Rgba = { rgb: [number, number, number]; alpha: number };

export function parseRgba(css: string): Rgba {
    const [r, g, b, a] = new Color(css).getSource();
    return { rgb: [r / 255, g / 255, b / 255], alpha: a ?? 1 };
}
export const rgbOps = (c: Rgba, op: 'rg' | 'RG') => `${c.rgb.map(num).join(' ')} ${op}\n`;

/** What `createLinearGradient` / `createRadialGradient` of the context give. */
export class PdfGradient {
    stops: { offset: number; color: string }[] = [];
    readonly coords: number[];
    constructor(coords: number[]) {
        this.coords = coords;
    }
    addColorStop(offset: number, color: string) {
        this.stops.push({ offset, color });
    }

    /** The pattern dictionary; `m` is the matrix in effect where it paints. */
    dict(m: M): string {
        const stops = [...this.stops].sort((a, b) => a.offset - b.offset);
        if (!stops.length) stops.push({ offset: 0, color: '#000000' });
        if (stops[0]!.offset > 0) stops.unshift({ ...stops[0]!, offset: 0 });
        const last = stops[stops.length - 1]!;
        if (last.offset < 1) stops.push({ ...last, offset: 1 });
        const rgb = (color: string) => `[${parseRgba(color).rgb.map(num).join(' ')}]`;
        const parts = stops
            .slice(1)
            .map(
                (s, i) =>
                    `<< /FunctionType 2 /Domain [0 1] /C0 ${rgb(stops[i]!.color)} /C1 ${rgb(s.color)} /N 1 >>`,
            );
        const bounds = stops.slice(1, -1).map((s) => num(s.offset));
        const shade =
            parts.length === 1
                ? parts[0]
                : `<< /FunctionType 3 /Domain [0 1] /Functions [${parts.join(' ')}] /Bounds [${bounds.join(' ')}] /Encode [${parts.map(() => '0 1').join(' ')}] >>`;
        const type = this.coords.length === 4 ? 2 : 3;
        return (
            `<< /Type /Pattern /PatternType 2 /Matrix [${m.map((v) => num6(v)).join(' ')}] /Shading << /ShadingType ${type} ` +
            `/ColorSpace /DeviceRGB /Coords [${this.coords.map(num6).join(' ')}] /Function ${shade} /Extend [true true] >> >>`
        );
    }
}

/** Percentage gradients live in a 0 … 1 box: four decimals would be too coarse. */
const num6 = (v: number) => {
    const r = Math.round(v * 1e6) / 1e6;
    return Number.isFinite(r) && r !== 0 ? r.toFixed(6).replace(/\.?0+$/, '') : '0';
};
