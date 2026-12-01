/**
 * Diagram spec (docs/PLATFORMS.md §10.3, 2026-12-01): one small JSON format for a diagram, used by the MCP server
 * (Claude drawing into a board) and, later, in-app AI and template generation. Nodes are labelled shapes, edges are
 * connectors; nodes without a position are laid out (a tree / layered graph, or a grid). Pure: no Fabric, no store.
 */
export const NODE_SHAPES = [
    'box',
    'rounded',
    'ellipse',
    'diamond',
    'hexagon',
    'pill',
    'note',
] as const;
export type NodeShape = (typeof NODE_SHAPES)[number];
export const EDGE_STYLES = ['straight', 'elbow', 'curved'] as const;
export type EdgeStyle = (typeof EDGE_STYLES)[number];

export interface DiagramNode {
    id: string;
    text: string;
    shape: NodeShape;
    /** page px of the node's centre; absent = laid out */
    x?: number;
    y?: number;
    width: number;
    height: number;
    /** fill, #rrggbb */
    color?: string;
}
export interface DiagramEdge {
    from: string;
    to: string;
    style: EdgeStyle;
}
export interface DiagramSpec {
    nodes: DiagramNode[];
    edges: DiagramEdge[];
    direction: 'down' | 'right';
}

export const MAX_NODES = 200;
export const MAX_EDGES = 400;
const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;

/** Checks and repairs a spec (from Claude, a file, a template). Errors say what was dropped. */
export function parseDiagramSpec(raw: unknown): { spec: DiagramSpec; errors: string[] } {
    const errors: string[] = [];
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const nodes: DiagramNode[] = [];
    const ids = new Set<string>();
    for (const [i, n] of (Array.isArray(r.nodes) ? r.nodes : []).entries()) {
        if (nodes.length >= MAX_NODES) {
            errors.push(`only the first ${MAX_NODES} nodes are used`);
            break;
        }
        const x = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
        const id = typeof x.id === 'string' && x.id.trim() ? x.id.trim().slice(0, 64) : `n${i + 1}`;
        if (ids.has(id)) {
            errors.push(`node "${id}" appears twice; the second one is dropped`);
            continue;
        }
        ids.add(id);
        const text =
            typeof x.text === 'string'
                ? x.text.slice(0, 500)
                : typeof x.label === 'string'
                  ? x.label.slice(0, 500)
                  : id;
        const shape = NODE_SHAPES.includes(x.shape as NodeShape)
            ? (x.shape as NodeShape)
            : 'rounded';
        nodes.push({
            id,
            text,
            shape,
            ...(num(x.x, -50_000, 50_000) !== undefined && num(x.y, -50_000, 50_000) !== undefined
                ? { x: num(x.x, -50_000, 50_000), y: num(x.y, -50_000, 50_000) }
                : {}),
            width: num(x.width, 40, 2000) ?? (shape === 'diamond' ? 180 : 160),
            height: num(x.height, 30, 2000) ?? (shape === 'diamond' ? 110 : 70),
            ...(typeof x.color === 'string' && HEX.test(x.color)
                ? { color: x.color.toLowerCase() }
                : {}),
        });
    }
    if (nodes.length === 0) errors.push('the spec has no nodes');
    const edges: DiagramEdge[] = [];
    for (const e of Array.isArray(r.edges) ? r.edges : []) {
        if (edges.length >= MAX_EDGES) {
            errors.push(`only the first ${MAX_EDGES} edges are used`);
            break;
        }
        const x = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
        const from = String(x.from ?? '');
        const to = String(x.to ?? '');
        if (!ids.has(from) || !ids.has(to) || from === to) {
            errors.push(`edge ${from} → ${to} does not join two nodes; dropped`);
            continue;
        }
        edges.push({
            from,
            to,
            style: EDGE_STYLES.includes(x.style as EdgeStyle) ? (x.style as EdgeStyle) : 'elbow',
        });
    }
    return {
        spec: { nodes, edges, direction: r.direction === 'right' ? 'right' : 'down' },
        errors,
    };
}

/**
 * Positions for nodes without one: layers by the longest path from the roots (a flowchart / tree reads top-down
 * or left-right), nodes of a layer side by side, everything centred on `center`. Nodes with x / y keep them.
 */
export function layoutDiagram(
    spec: DiagramSpec,
    center: { x: number; y: number },
): Map<string, { x: number; y: number }> {
    const out = new Map<string, { x: number; y: number }>();
    const free = spec.nodes.filter((n) => n.x === undefined || n.y === undefined);
    for (const n of spec.nodes)
        if (n.x !== undefined && n.y !== undefined) out.set(n.id, { x: n.x, y: n.y });
    if (free.length === 0) return out;

    const freeIds = new Set(free.map((n) => n.id));
    const layer = new Map<string, number>(free.map((n) => [n.id, 0]));
    // longest-path layering (cycles are cut after |nodes| rounds)
    for (let round = 0; round < free.length; round++) {
        let moved = false;
        for (const e of spec.edges) {
            if (!freeIds.has(e.from) || !freeIds.has(e.to)) continue;
            const want = (layer.get(e.from) ?? 0) + 1;
            if (want > (layer.get(e.to) ?? 0) && want < free.length) {
                layer.set(e.to, want);
                moved = true;
            }
        }
        if (!moved) break;
    }
    const layers: string[][] = [];
    for (const n of free) (layers[layer.get(n.id) ?? 0] ??= []).push(n.id);
    const size = new Map(spec.nodes.map((n) => [n.id, n]));
    const gapAlong = 80;
    const gapAcross = 50;
    const down = spec.direction === 'down';
    const rows = layers.filter(Boolean);
    const depth = (row: string[]) =>
        Math.max(...row.map((id) => (down ? size.get(id)!.height : size.get(id)!.width)));
    const totalAlong = rows.reduce((t, row) => t + depth(row), 0) + gapAlong * (rows.length - 1);
    let along = -totalAlong / 2;
    for (const row of rows) {
        const d = depth(row);
        const widths = row.map((id) => (down ? size.get(id)!.width : size.get(id)!.height));
        const totalAcross = widths.reduce((a, b) => a + b, 0) + gapAcross * (row.length - 1);
        let across = -totalAcross / 2;
        row.forEach((id, i) => {
            const a = along + d / 2;
            const c = across + widths[i] / 2;
            out.set(
                id,
                down ? { x: center.x + c, y: center.y + a } : { x: center.x + a, y: center.y + c },
            );
            across += widths[i] + gapAcross;
        });
        along += d + gapAlong;
    }
    return out;
}

/** Catalog shape for a node shape (text shapes: type inside them). */
export const CATALOG_SHAPE: Record<NodeShape, string> = {
    box: 'text-rect',
    rounded: 'text-rounded',
    ellipse: 'text-ellipse',
    diamond: 'text-diamond',
    hexagon: 'text-hexagon',
    pill: 'text-pill',
    note: 'sticky',
};
