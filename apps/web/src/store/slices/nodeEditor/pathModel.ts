/* eslint-disable @typescript-eslint/no-explicit-any -- Fabric path commands and shapes of any type, moved as they were */
/**
 * The node editor's model of an outline: sub-paths of anchors with bezier handles, and the lossless way there and back
 * (shape → path commands → anchors → path commands). Pure; moved out of createNodeEditorSlice (2026-12-03).
 */
import * as fabric from 'fabric';

export type Pt = { x: number; y: number };
export type HandleKind = 'in' | 'out';

export interface SubPath {
    nodes: Anchor[];
    closed: boolean;
}

export interface Anchor {
    x: number;
    y: number;
    inH: Pt | null; // handle controlling the segment BEFORE this anchor
    outH: Pt | null; // handle controlling the segment AFTER this anchor
    smooth: boolean; // true => handles are kept collinear
    parent: SubPath;
}

export const EPS = 1e-6;
const KAPPA = 0.5522847498307936;

/* ============================================================
   Small math helpers
============================================================ */
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
});
export const cloneCommands = (c: any[]): any[] => c.map((s) => [...s]);
export const nz = (anchor: Pt, h: Pt): Pt | null => (dist(anchor, h) < EPS ? null : h);

export function copyProps(from: any, to: any, keys: readonly string[]) {
    for (const k of keys) if (from[k] !== undefined) to.set(k, from[k]);
}

export function cubicPt(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    return {
        x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
        y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    };
}

export function cubicExtremaT(p0: number, p1: number, p2: number, p3: number): number[] {
    const d0 = p1 - p0;
    const d1 = p2 - p1;
    const d2 = p3 - p2;
    const a = d0 - 2 * d1 + d2;
    const b = 2 * (d1 - d0);
    const c = d0;
    const ts: number[] = [];
    if (Math.abs(a) < 1e-12) {
        if (Math.abs(b) > 1e-12) ts.push(-c / b);
    } else {
        const disc = b * b - 4 * a * c;
        if (disc >= 0) {
            const s = Math.sqrt(disc);
            ts.push((-b + s) / (2 * a), (-b - s) / (2 * a));
        }
    }
    return ts.filter((t) => t > 0 && t < 1);
}

/* ============================================================
   Model <-> path commands
============================================================ */
export function makeAnchor(parent: SubPath, x: number, y: number): Anchor {
    return { x, y, inH: null, outH: null, smooth: false, parent };
}

export const isCurve = (a: Anchor, b: Anchor) => !!(a.outH || b.inH);

export function segPts(a: Anchor, b: Anchor): [Pt, Pt, Pt, Pt] {
    return [a, a.outH ?? a, b.inH ?? b, b];
}

/** Parse any fabric path data into anchors + handles (Q is elevated to C exactly). */
export function parseCommands(raw: any[]): SubPath[] {
    const util: any = fabric.util;
    const simple: any[] =
        typeof util.makePathSimpler === 'function' ? util.makePathSimpler(raw) : raw;

    const subs: SubPath[] = [];
    let cur: SubPath | null = null;
    let start: Pt | null = null;

    for (const seg of simple) {
        const cmd = String(seg[0]).toUpperCase();

        if (cmd === 'M') {
            cur = { nodes: [], closed: false };
            subs.push(cur);
            cur.nodes.push(makeAnchor(cur, seg[1], seg[2]));
            start = { x: seg[1], y: seg[2] };
            continue;
        }

        if (cmd === 'Z') {
            if (cur) {
                cur.closed = true;
                const f = cur.nodes[0];
                const l = cur.nodes[cur.nodes.length - 1];
                if (cur.nodes.length > 1 && dist(f, l) < EPS) {
                    f.inH = l.inH; // closing curve ended exactly on the start point
                    cur.nodes.pop();
                }
            }
            cur = null; // a following drawing command implicitly starts at `start`
            continue;
        }

        if (!cur) {
            if (!start) continue;
            cur = { nodes: [], closed: false };
            subs.push(cur);
            cur.nodes.push(makeAnchor(cur, start.x, start.y));
        }

        const prev = cur.nodes[cur.nodes.length - 1];

        if (cmd === 'L') {
            cur.nodes.push(makeAnchor(cur, seg[1], seg[2]));
        } else if (cmd === 'C') {
            prev.outH = { x: seg[1], y: seg[2] };
            const n = makeAnchor(cur, seg[5], seg[6]);
            n.inH = { x: seg[3], y: seg[4] };
            cur.nodes.push(n);
        } else if (cmd === 'Q') {
            const q = { x: seg[1], y: seg[2] };
            const e = { x: seg[3], y: seg[4] };
            prev.outH = {
                x: prev.x + (2 / 3) * (q.x - prev.x),
                y: prev.y + (2 / 3) * (q.y - prev.y),
            };
            const n = makeAnchor(cur, e.x, e.y);
            n.inH = { x: e.x + (2 / 3) * (q.x - e.x), y: e.y + (2 / 3) * (q.y - e.y) };
            cur.nodes.push(n);
        }
    }

    // Normalise degenerate handles and detect smooth nodes.
    for (const sub of subs) {
        for (const a of sub.nodes) {
            if (a.inH) a.inH = nz(a, a.inH);
            if (a.outH) a.outH = nz(a, a.outH);
            if (a.inH && a.outH) {
                const v1 = { x: a.inH.x - a.x, y: a.inH.y - a.y };
                const v2 = { x: a.outH.x - a.x, y: a.outH.y - a.y };
                const l1 = Math.hypot(v1.x, v1.y);
                const l2 = Math.hypot(v2.x, v2.y);
                const cross = (v1.x * v2.y - v1.y * v2.x) / (l1 * l2);
                const dot = (v1.x * v2.x + v1.y * v2.y) / (l1 * l2);
                a.smooth = Math.abs(cross) < 0.01 && dot < 0;
            }
        }
    }
    return subs;
}

export function buildCommands(subs: SubPath[]): any[] {
    const out: any[] = [];
    for (const sub of subs) {
        const n = sub.nodes.length;
        if (n < 2) continue;
        out.push(['M', sub.nodes[0].x, sub.nodes[0].y]);
        const count = sub.closed ? n : n - 1;
        for (let i = 0; i < count; i++) {
            const a = sub.nodes[i];
            const b = sub.nodes[(i + 1) % n];
            if (isCurve(a, b)) {
                const c1 = a.outH ?? a;
                const c2 = b.inH ?? b;
                out.push(['C', c1.x, c1.y, c2.x, c2.y, b.x, b.y]);
            } else if (!(sub.closed && i === n - 1)) {
                out.push(['L', b.x, b.y]); // closing straight segment is implied by Z
            }
        }
        if (sub.closed) out.push(['Z']);
    }
    return out;
}

export function computeBounds(subs: SubPath[]) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const ext = (p: Pt) => {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
    };
    for (const sub of subs) {
        const n = sub.nodes.length;
        if (n < 2) continue;
        sub.nodes.forEach(ext);
        const count = sub.closed ? n : n - 1;
        for (let i = 0; i < count; i++) {
            const a = sub.nodes[i];
            const b = sub.nodes[(i + 1) % n];
            if (!isCurve(a, b)) continue;
            const [p0, p1, p2, p3] = segPts(a, b);
            const ts = [
                ...cubicExtremaT(p0.x, p1.x, p2.x, p3.x),
                ...cubicExtremaT(p0.y, p1.y, p2.y, p3.y),
            ];
            ts.forEach((t) => ext(cubicPt(p0, p1, p2, p3, t)));
        }
    }
    if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    return { minX, minY, maxX, maxY };
}

/* ============================================================
   Geometry extraction (any supported object -> path commands)
   Local coordinates follow Fabric's convention:
   canvasPoint = objectMatrix * (P - pathOffset)
============================================================ */
export function ellipseCommands(rx: number, ry: number): any[] {
    const kx = KAPPA * rx;
    const ky = KAPPA * ry;
    return [
        ['M', rx, 0],
        ['C', rx, ky, kx, ry, 0, ry],
        ['C', -kx, ry, -rx, ky, -rx, 0],
        ['C', -rx, -ky, -kx, -ry, 0, -ry],
        ['C', kx, -ry, rx, -ky, rx, 0],
        ['Z'],
    ];
}

export function rectCommands(w: number, h: number, rxIn: number, ryIn: number): any[] {
    const x = -w / 2;
    const y = -h / 2;
    const rx = rxIn ? Math.min(rxIn, w / 2) : 0;
    const ry = ryIn ? Math.min(ryIn, h / 2) : 0;
    if (!rx && !ry) {
        return [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
    }
    const kx = KAPPA * rx;
    const ky = KAPPA * ry;
    return [
        ['M', x + rx, y],
        ['L', x + w - rx, y],
        ['C', x + w - rx + kx, y, x + w, y + ry - ky, x + w, y + ry],
        ['L', x + w, y + h - ry],
        ['C', x + w, y + h - ry + ky, x + w - rx + kx, y + h, x + w - rx, y + h],
        ['L', x + rx, y + h],
        ['C', x + rx - kx, y + h, x, y + h - ry + ky, x, y + h - ry],
        ['L', x, y + ry],
        ['C', x, y + ry - ky, x + rx - kx, y, x + rx, y],
        ['Z'],
    ];
}

export function extractGeometry(obj: any): { commands: any[]; offset: Pt } | null {
    if (obj instanceof fabric.Path) {
        return {
            commands: cloneCommands(obj.path as any[]),
            offset: { x: obj.pathOffset.x, y: obj.pathOffset.y },
        };
    }
    const zero = { x: 0, y: 0 };
    if (obj instanceof fabric.Rect) {
        return {
            commands: rectCommands(obj.width, obj.height, obj.rx || 0, obj.ry || 0),
            offset: zero,
        };
    }
    if (obj instanceof fabric.Circle) {
        return { commands: ellipseCommands(obj.radius, obj.radius), offset: zero };
    }
    if (obj instanceof fabric.Ellipse) {
        return { commands: ellipseCommands(obj.rx, obj.ry), offset: zero };
    }
    if (obj instanceof fabric.Triangle) {
        const w = obj.width / 2;
        const h = obj.height / 2;
        return { commands: [['M', -w, h], ['L', 0, -h], ['L', w, h], ['Z']], offset: zero };
    }
    if (obj instanceof fabric.Polyline) {
        // Polygon extends Polyline
        const pts: Pt[] = (obj as any).points || [];
        if (pts.length < 2) return null;
        const cmds: any[] = pts.map((p, i) => [i === 0 ? 'M' : 'L', p.x, p.y]);
        if (obj instanceof fabric.Polygon) cmds.push(['Z']);
        const off = (obj as any).pathOffset || zero;
        return { commands: cmds, offset: { x: off.x, y: off.y } };
    }
    if (obj instanceof fabric.Line) {
        const p = (obj as any).calcLinePoints();
        return {
            commands: [
                ['M', p.x1, p.y1],
                ['L', p.x2, p.y2],
            ],
            offset: zero,
        };
    }
    return null; // text, image, group... not supported
}
