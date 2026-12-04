/** Re-arranging a diagram already on the board: which shapes the connectors join, and where each one goes. Pure. */
import { layoutDiagram, type DiagramEdge } from './spec';

export interface ArrangeNode {
    id: string;
    width: number;
    height: number;
    /** where it is now (centre) */
    x: number;
    y: number;
}
export type Direction = 'down' | 'right';

/** New centres for the joined nodes (nodes no edge touches stay); the diagram keeps its middle. */
export function arrangeNodes(
    nodes: readonly ArrangeNode[],
    edges: readonly Pick<DiagramEdge, 'from' | 'to'>[],
    direction: Direction,
): Map<string, { x: number; y: number }> {
    const known = new Set(nodes.map((n) => n.id));
    const real = edges.filter((e) => e.from !== e.to && known.has(e.from) && known.has(e.to));
    const touched = new Set(real.flatMap((e) => [e.from, e.to]));
    // reading order decides ties, so a second run changes nothing
    const down = direction === 'down';
    const joined = nodes
        .filter((n) => touched.has(n.id))
        .sort((a, b) => (down ? a.y - b.y || a.x - b.x : a.x - b.x || a.y - b.y));
    if (!joined.length) return new Map();
    const span = (pick: (n: ArrangeNode) => [number, number]) => {
        const all = joined.map(pick);
        return (Math.min(...all.map((s) => s[0])) + Math.max(...all.map((s) => s[1]))) / 2;
    };
    const center = {
        x: span((n) => [n.x - n.width / 2, n.x + n.width / 2]),
        y: span((n) => [n.y - n.height / 2, n.y + n.height / 2]),
    };
    return layoutDiagram(
        {
            nodes: joined.map(({ id, width, height }) => ({
                id,
                text: '',
                shape: 'box',
                width,
                height,
            })),
            edges: real.map((e) => ({ ...e, style: 'elbow' })),
            direction,
        },
        center,
    );
}
