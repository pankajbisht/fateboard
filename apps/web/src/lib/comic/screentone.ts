/**
 * Screentones (manga tone sheets, 2026-11-17), pure drawing helpers. A tone is a seamless tile (dots, lines,
 * cross-hatch or noise) used as a Fabric pattern fill, turned by `angle` (pattern transform). The settings are
 * kept on the object (`toneParams`, in CUSTOM_PROPS) so the Comic panel can show and change them.
 */
import { mulberry32 } from '@/lib/brushes/stamp/rng';

export const TONE_KINDS = ['dots', 'lines', 'cross', 'noise'] as const;
export type ToneKind = (typeof TONE_KINDS)[number];

export interface ToneParams {
    kind: ToneKind;
    /** Cell size (lines per inch, inverted), px, 3 … 40. */
    spacing: number;
    /** Ink coverage, 0.05 … 0.95. */
    density: number;
    /** Screen angle, degrees, 0 … 180. */
    angle: number;
    color: string;
    /** Gradient tone (2026-12-01): how much the tone fades out across the shape, 0 (flat) … 1 (to nothing). */
    fade: number;
    /** Direction the tone fades towards, degrees (90 = down). */
    fadeAngle: number;
}

export const DEFAULT_TONE: ToneParams = {
    kind: 'dots',
    spacing: 8,
    density: 0.3,
    angle: 45,
    color: '#000000',
    fade: 0,
    fadeAngle: 90,
};

const clamp = (v: unknown, lo: number, hi: number, d: number) =>
    Number.isFinite(Number(v)) && v !== null && v !== ''
        ? Math.min(hi, Math.max(lo, Number(v)))
        : d;

export function normalizeTone(input: unknown): ToneParams {
    const r = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const angle = clamp(r.angle, -1e6, 1e6, DEFAULT_TONE.angle);
    return {
        kind: TONE_KINDS.includes(r.kind as ToneKind) ? (r.kind as ToneKind) : DEFAULT_TONE.kind,
        spacing: Math.round(clamp(r.spacing, 3, 40, DEFAULT_TONE.spacing)),
        density: clamp(r.density, 0.05, 0.95, DEFAULT_TONE.density),
        angle: ((angle % 180) + 180) % 180,
        color:
            typeof r.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color)
                ? r.color
                : DEFAULT_TONE.color,
        fade: clamp(r.fade, 0, 1, DEFAULT_TONE.fade),
        fadeAngle: ((clamp(r.fadeAngle, -1e6, 1e6, DEFAULT_TONE.fadeAngle) % 360) + 360) % 360,
    };
}

/** Tile side, px: one cell, or a larger random patch for noise. */
export const toneTileSize = (p: ToneParams) => (p.kind === 'noise' ? 64 : p.spacing);

/** Paint one seamless tile (size × size) on a transparent context. */
export function paintToneTile(ctx: CanvasRenderingContext2D, p: ToneParams, size: number) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = p.color;
    if (p.kind === 'dots') {
        // area of one dot = density × cell area; a dot at the centre and quarter dots at the corners (seamless)
        const r = Math.sqrt((p.density * size * size) / Math.PI) / Math.SQRT2;
        const dot = (x: number, y: number) => {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        };
        dot(size / 2, size / 2);
        for (const [x, y] of [
            [0, 0],
            [size, 0],
            [0, size],
            [size, size],
        ])
            dot(x, y);
    } else if (p.kind === 'lines') {
        ctx.fillRect(0, 0, size, size * p.density);
    } else if (p.kind === 'cross') {
        const t = size * (1 - Math.sqrt(1 - p.density));
        ctx.fillRect(0, 0, size, t);
        ctx.fillRect(0, 0, t, size);
    } else {
        const rnd = mulberry32(Math.round(p.density * 1000) + 7);
        const count = Math.round(size * size * p.density * 0.25);
        for (let i = 0; i < count; i++)
            ctx.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), 1, 1);
    }
}

/**
 * A tile canvas for a tone fill (one `paintToneTile` cell). `paper` fills behind the dots (character art drawn
 * on white); without it the tile is transparent (a tone over existing art). Null when there is no 2D context.
 */
export function toneTile(doc: Document, p: ToneParams, paper?: string): HTMLCanvasElement | null {
    const size = toneTileSize(p);
    const dots = doc.createElement('canvas');
    dots.width = dots.height = size;
    const dctx = dots.getContext('2d');
    if (!dctx) return null;
    paintToneTile(dctx, p, size);
    if (!paper) return dots;
    const tile = doc.createElement('canvas');
    tile.width = tile.height = size;
    const ctx = tile.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(dots, 0, 0);
    return tile;
}

/** The pattern transform that turns a tone to its screen angle. */
export function tonePatternMatrix(
    angleDeg: number,
): [number, number, number, number, number, number] {
    const a = (angleDeg * Math.PI) / 180;
    return [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
}

/** Longest side of a gradient tone's picture; bigger shapes stretch it (the pattern transform scales it up). */
const MAX_GRADIENT_SIDE = 2048;

/**
 * A gradient tone (manga "gradation tone", 2026-12-01): one picture the size of the shape (w × h, local px), a dot
 * screen at `angle` whose dots shrink along `fadeAngle` by `fade`. Used once (no repeat). Returns the picture and
 * the scale it was drawn at (≤ 1); null without a 2D context.
 */
export function gradientToneTile(
    doc: Document,
    p: ToneParams,
    w: number,
    h: number,
): { tile: HTMLCanvasElement; scale: number } | null {
    const scale = Math.min(1, MAX_GRADIENT_SIDE / Math.max(w, h, 1));
    const tile = doc.createElement('canvas');
    tile.width = Math.max(1, Math.round(w * scale));
    tile.height = Math.max(1, Math.round(h * scale));
    const ctx = tile.getContext('2d');
    if (!ctx) return null;
    ctx.scale(scale, scale);
    ctx.fillStyle = p.color;
    // fade: 0 at the side the direction points away from, 1 at the side it points to
    const f = (p.fadeAngle * Math.PI) / 180;
    const fx = Math.cos(f);
    const fy = Math.sin(f);
    const span = Math.abs(fx) * w + Math.abs(fy) * h || 1;
    const start = Math.min(0, fx * w) + Math.min(0, fy * h);
    // one dot per lattice cell (cell = spacing / √2: the same look as the flat dots tone)
    const cell = p.spacing / Math.SQRT2;
    const a = ((p.angle + 45) * Math.PI) / 180;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const reach = Math.ceil(Math.hypot(w, h) / cell) + 1;
    const cx = w / 2;
    const cy = h / 2;
    for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
            const x = cx + (i * ux - j * uy) * cell;
            const y = cy + (i * uy + j * ux) * cell;
            if (x < -cell || y < -cell || x > w + cell || y > h + cell) continue;
            const t = Math.min(1, Math.max(0, (x * fx + y * fy - start) / span));
            const density = p.density * (1 - p.fade * t);
            if (density <= 0.002) continue;
            ctx.beginPath();
            ctx.arc(x, y, Math.sqrt((density * cell * cell) / Math.PI), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    return { tile, scale };
}
