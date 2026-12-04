/**
 * Draggable balloon tails (manga kit v2, 2026-12-01): the speech balloons' outline rebuilt as a body plus a tail
 * pointing at a tip the user drags. Pure geometry in the catalog's 100 × 100 authoring box (comicBalloons.ts):
 * the tip may lie outside it (a long tail).
 */
export interface TailPt {
    x: number;
    y: number;
}

type Body =
    | { kind: 'oval'; cx: number; cy: number; rx: number; ry: number }
    | { kind: 'box'; x: number; y: number; w: number; h: number; r: number };

/** The balloons whose tail can be dragged: their body and where the catalog drew the tip. */
export const TAILED_BALLOONS: Record<string, { body: Body; tip: TailPt }> = {
    'balloon-speech': {
        body: { kind: 'oval', cx: 50, cy: 42, rx: 50, ry: 42 },
        tip: { x: 14, y: 100 },
    },
    'balloon-speech-right': {
        body: { kind: 'oval', cx: 50, cy: 42, rx: 50, ry: 42 },
        tip: { x: 86, y: 100 },
    },
    'balloon-box': {
        body: { kind: 'box', x: 0, y: 0, w: 100, h: 80, r: 10 },
        tip: { x: 22, y: 100 },
    },
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const pt = (p: TailPt) => `${r1(p.x)} ${r1(p.y)}`;

/** Half the tail's width where it leaves an oval body, radians. */
const OVAL_BASE = 0.2;
/** Half the tail's width where it leaves a box body, authoring units. */
const BOX_BASE = 8;

function ovalPath(b: Extract<Body, { kind: 'oval' }>, tip: TailPt): string {
    const nx = (tip.x - b.cx) / b.rx;
    const ny = (tip.y - b.cy) / b.ry;
    const at = (a: number) => ({ x: b.cx + b.rx * Math.cos(a), y: b.cy + b.ry * Math.sin(a) });
    if (Math.hypot(nx, ny) < 1.08) {
        // the tip is inside the balloon: no tail
        const l = at(Math.PI);
        const r = at(0);
        return `M ${pt(l)} A ${b.rx} ${b.ry} 0 1 1 ${pt(r)} A ${b.rx} ${b.ry} 0 1 1 ${pt(l)} Z`;
    }
    const a = Math.atan2(ny, nx);
    const start = at(a + OVAL_BASE);
    const end = at(a - OVAL_BASE);
    // from one side of the tail the long way round to the other, then out to the tip and back
    return `M ${pt(start)} A ${b.rx} ${b.ry} 0 1 1 ${pt(end)} L ${pt(tip)} Z`;
}

function boxPath(b: Extract<Body, { kind: 'box' }>, tip: TailPt): string {
    const { x, y, w, h, r } = b;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const dx = (tip.x - cx) / (w / 2);
    const dy = (tip.y - cy) / (h / 2);
    const inside = Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
    // the side the tip is past (by the larger normalised distance)
    const side = inside
        ? null
        : Math.abs(dy) >= Math.abs(dx)
          ? dy > 0
              ? 'bottom'
              : 'top'
          : dx > 0
            ? 'right'
            : 'left';
    const clampAlong = (v: number, lo: number, hi: number) =>
        Math.min(hi - r - BOX_BASE, Math.max(lo + r + BOX_BASE, v));
    const tail = (a: TailPt, b2: TailPt) => ` L ${pt(a)} L ${pt(tip)} L ${pt(b2)}`;

    let d = `M ${pt({ x: x + r, y })}`;
    if (side === 'top') {
        const m = clampAlong(tip.x, x, x + w);
        d += tail({ x: m - BOX_BASE, y }, { x: m + BOX_BASE, y });
    }
    d += ` L ${pt({ x: x + w - r, y })} Q ${pt({ x: x + w, y })} ${pt({ x: x + w, y: y + r })}`;
    if (side === 'right') {
        const m = clampAlong(tip.y, y, y + h);
        d += tail({ x: x + w, y: m - BOX_BASE }, { x: x + w, y: m + BOX_BASE });
    }
    d += ` L ${pt({ x: x + w, y: y + h - r })} Q ${pt({ x: x + w, y: y + h })} ${pt({ x: x + w - r, y: y + h })}`;
    if (side === 'bottom') {
        const m = clampAlong(tip.x, x, x + w);
        d += tail({ x: m + BOX_BASE, y: y + h }, { x: m - BOX_BASE, y: y + h });
    }
    d += ` L ${pt({ x: x + r, y: y + h })} Q ${pt({ x, y: y + h })} ${pt({ x, y: y + h - r })}`;
    if (side === 'left') {
        const m = clampAlong(tip.y, y, y + h);
        d += tail({ x, y: m + BOX_BASE }, { x, y: m - BOX_BASE });
    }
    d += ` L ${pt({ x, y: y + r })} Q ${pt({ x, y })} ${pt({ x: x + r, y })} Z`;
    return d;
}

/** The outline (SVG path data, authoring box) of a tailed balloon with its tail at `tip`; null if not tailed. */
export function balloonPathD(type: string, tip: TailPt): string | null {
    const spec = TAILED_BALLOONS[type];
    if (!spec) return null;
    return spec.body.kind === 'oval' ? ovalPath(spec.body, tip) : boxPath(spec.body, tip);
}

/** A stored tip, checked (finite, within a sane distance of the box), else the catalog's. */
export function tailTipOf(type: string, raw: unknown): TailPt | null {
    const spec = TAILED_BALLOONS[type];
    if (!spec) return null;
    const t = raw as Partial<TailPt> | null;
    const ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 2000;
    return t && ok(t.x) && ok(t.y) ? { x: t.x as number, y: t.y as number } : spec.tip;
}
