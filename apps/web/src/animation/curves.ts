import type { Bezier, EasingName, Keyframe } from './types';

/* ══════════════════════════════ Easing ══════════════════════════════ */

const c1 = 1.70158;
const c2 = c1 * 1.525;
const c3 = c1 + 1;
const c4 = (2 * Math.PI) / 3;

export const EASINGS: Record<EasingName, (t: number) => number> = {
    linear: (t) => t,
    hold: (t) => (t < 1 ? 0 : 1),
    easeInQuad: (t) => t * t,
    easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
    easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    easeInCubic: (t) => t * t * t,
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    easeInExpo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
    easeOutExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    easeInOutExpo: (t) =>
        t === 0
            ? 0
            : t === 1
              ? 1
              : t < 0.5
                ? Math.pow(2, 20 * t - 10) / 2
                : (2 - Math.pow(2, -20 * t + 10)) / 2,
    easeOutBack: (t) => 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2),
    easeInOutBack: (t) =>
        t < 0.5
            ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
            : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2,
    easeOutElastic: (t) =>
        t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1,
    easeOutBounce: (t) => {
        const n1 = 7.5625;
        const d1 = 2.75;
        if (t < 1 / d1) return n1 * t * t;
        if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
        if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
        return n1 * (t -= 2.625 / d1) * t + 0.984375;
    },
    spring: (t) => (t >= 1 ? 1 : 1 - Math.exp(-6.5 * t) * Math.cos(13 * t)),
    /**
     * Auto (smooth): the sampler fits one curve through the neighbouring keys (`./sampling`), so motion flows
     * through middle keys. On its own (two keys, a curve preview) it is this smoothstep, the same curve.
     */
    auto: (t) => t * t * (3 - 2 * t),
};

export const EASING_NAMES = Object.keys(EASINGS) as EasingName[];

/** Standard cubic-bezier approximations, used when the user switches a named easing to "custom". */
export const NAMED_BEZIER: Partial<Record<EasingName, Bezier>> = {
    linear: [0, 0, 1, 1],
    easeInQuad: [0.11, 0, 0.5, 0],
    easeOutQuad: [0.5, 1, 0.89, 1],
    easeInOutQuad: [0.45, 0, 0.55, 1],
    easeInCubic: [0.32, 0, 0.67, 0],
    easeOutCubic: [0.33, 1, 0.68, 1],
    easeInOutCubic: [0.65, 0, 0.35, 1],
    easeInExpo: [0.7, 0, 0.84, 0],
    easeOutExpo: [0.16, 1, 0.3, 1],
    easeInOutExpo: [0.87, 0, 0.13, 1],
    easeOutBack: [0.34, 1.56, 0.64, 1],
    easeInOutBack: [0.68, -0.6, 0.32, 1.6],
};

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;
    const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
    const sy = (t: number) => ((ay * t + by) * t + cy) * t;
    const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

    return (x) => {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        let t = x;
        for (let i = 0; i < 8; i++) {
            const err = sx(t) - x;
            if (Math.abs(err) < 1e-6) return sy(t);
            const d = dx(t);
            if (Math.abs(d) < 1e-6) break;
            t -= err / d;
        }
        let lo = 0;
        let hi = 1;
        t = x;
        for (let i = 0; i < 28; i++) {
            const v = sx(t);
            if (Math.abs(v - x) < 1e-6) break;
            if (x > v) lo = t;
            else hi = t;
            t = (lo + hi) / 2;
        }
        return sy(t);
    };
}

const bezierCache = new Map<string, (x: number) => number>();

/** Eased progress (0..1, may overshoot) for a keyframe's outgoing segment. */
export function easeKeyframe(k: Pick<Keyframe, 'easing' | 'bezier'>, p: number): number {
    if (k.bezier) {
        const key = k.bezier.join(',');
        let fn = bezierCache.get(key);
        if (!fn) {
            fn = cubicBezier(...k.bezier);
            if (bezierCache.size > 200) bezierCache.clear();
            bezierCache.set(key, fn);
        }
        return fn(p);
    }
    return EASINGS[k.easing](p);
}

/* ══════════════════════════════ Colour ══════════════════════════════ */

type RGBA = [number, number, number, number];
const colorCache = new Map<string, RGBA>();
let colorCtx: CanvasRenderingContext2D | null = null;

export function parseColor(input: string): RGBA {
    const hit = colorCache.get(input);
    if (hit) return hit;
    colorCtx ??= document.createElement('canvas').getContext('2d');
    let out: RGBA = [0, 0, 0, 1];
    if (colorCtx) {
        colorCtx.fillStyle = '#000000';
        colorCtx.fillStyle = input; // the browser normalises any CSS colour
        const v = colorCtx.fillStyle as string;
        if (v.startsWith('#')) {
            const n = parseInt(v.slice(1), 16);
            out = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
        } else {
            const m = v.match(/rgba?\(([^)]+)\)/);
            if (m) {
                const p = m[1].split(',').map((s) => parseFloat(s));
                out = [p[0], p[1], p[2], p[3] ?? 1];
            }
        }
    }
    colorCache.set(input, out);
    return out;
}

export const toHex = (input: string): string => {
    const [r, g, b] = parseColor(input);
    return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
};

export const lerpColor = (a: string, b: string, e: number): string => {
    const A = parseColor(a);
    const B = parseColor(b);
    const m = (i: number) => A[i] + (B[i] - A[i]) * e;
    return `rgba(${Math.round(m(0))},${Math.round(m(1))},${Math.round(m(2))},${Math.max(0, Math.min(1, m(3))).toFixed(3)})`;
};
