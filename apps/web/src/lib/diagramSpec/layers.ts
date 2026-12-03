import type { DiagramEdge } from './spec';

/**
 * Layers of a flowchart: each node goes one layer after its latest parent. Edges that lead back (a "try again" loop)
 * are left out, so a loop neither pushes its nodes apart nor repeats them. Nodes in a layer follow their parents'
 * order (fewer crossing lines). Pure.
 */
export function layerNodes(
    ids: readonly string[],
    edges: readonly Pick<DiagramEdge, 'from' | 'to'>[],
): string[][] {
    const next = new Map<string, string[]>(ids.map((id) => [id, []]));
    const incoming = new Set<string>();
    for (const e of edges) {
        if (!next.has(e.from) || !next.has(e.to)) continue;
        next.get(e.from)!.push(e.to);
        incoming.add(e.to);
    }

    // depth-first from the roots (then from whatever only a loop reaches): an edge to an open node leads back
    const state = new Map<string, 'open' | 'done'>();
    const forward: [string, string][] = [];
    const order: string[] = [];
    const visit = (root: string) => {
        const stack = [{ id: root, i: 0 }];
        state.set(root, 'open');
        while (stack.length) {
            const top = stack[stack.length - 1];
            const to = next.get(top.id)![top.i++];
            if (to === undefined) {
                state.set(top.id, 'done');
                order.push(top.id);
                stack.pop();
            } else if (state.get(to) !== 'open') {
                forward.push([top.id, to]);
                if (!state.has(to)) {
                    state.set(to, 'open');
                    stack.push({ id: to, i: 0 });
                }
            }
        }
    };
    for (const id of ids) if (!incoming.has(id) && !state.has(id)) visit(id);
    for (const id of ids) if (!state.has(id)) visit(id);

    const parents = new Map<string, string[]>(ids.map((id) => [id, []]));
    for (const [from, to] of forward) parents.get(to)!.push(from);
    const layer = new Map<string, number>();
    for (const id of order.reverse())
        layer.set(id, Math.max(-1, ...parents.get(id)!.map((p) => layer.get(p)!)) + 1);

    const layers: string[][] = [];
    for (const id of ids) (layers[layer.get(id)!] ??= []).push(id);
    const place = new Map<string, number>();
    return layers.map((row) => {
        const at = (id: string) => {
            const seen = parents.get(id)!.map((p) => place.get(p)!);
            return seen.length ? seen.reduce((a, b) => a + b, 0) / seen.length : 0;
        };
        const sorted = row
            .map((id, i) => ({ id, i, at: at(id) }))
            .sort((a, b) => a.at - b.at || a.i - b.i)
            .map((n) => n.id);
        sorted.forEach((id, i) => place.set(id, i - (sorted.length - 1) / 2));
        return sorted;
    });
}
