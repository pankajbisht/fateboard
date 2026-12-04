/** Edits of several nodes at once (and joining two ends) on the node editor's model. Pure. */
import { EPS, dist, type Anchor, type SubPath } from './pathModel';

/** Fewest nodes a sub-path can have. */
export const minNodes = (sub: SubPath) => (sub.closed ? 3 : 2);

/**
 * The sub-paths without these nodes. A sub-path picked whole goes away when another one stays; one that would be left
 * with too few nodes is kept as it is. Null = nothing can be deleted.
 */
export function withoutNodes(subs: SubPath[], picked: ReadonlySet<Anchor>): SubPath[] | null {
    const left = subs.map((sub) => sub.nodes.filter((n) => !picked.has(n)));
    const keeps = left.some((nodes, i) => nodes.length >= minNodes(subs[i]));
    const next = subs.flatMap((sub, i) => {
        if (!left[i].length && keeps) return [];
        return left[i].length >= minNodes(sub)
            ? [{ sub, nodes: left[i] }]
            : [{ sub, nodes: sub.nodes }];
    });
    const changed =
        next.length < subs.length || next.some((n) => n.nodes.length < n.sub.nodes.length);
    if (!changed) return null;
    next.forEach(({ sub, nodes }) => (sub.nodes = nodes));
    return next.map((n) => n.sub);
}

const isEnd = (a: Anchor) => {
    const { nodes, closed } = a.parent;
    return !closed && (nodes[0] === a || nodes[nodes.length - 1] === a);
};

/** Two ends of different open sub-paths (one sub-path's own two ends: Close path does that). */
export const canJoin = (picked: readonly Anchor[]) =>
    picked.length === 2 && picked.every(isEnd) && picked[0].parent !== picked[1].parent;

const reverse = (sub: SubPath) => {
    sub.nodes.reverse();
    for (const n of sub.nodes) [n.inH, n.outH] = [n.outH, n.inH];
};

/** Makes one sub-path of two by joining these ends: a straight line, or one node when they touch. */
export function joinEnds(subs: SubPath[], a: Anchor, b: Anchor): SubPath[] | null {
    if (!canJoin([a, b])) return null;
    const [first, second] = [a.parent, b.parent];
    if (first.nodes[first.nodes.length - 1] !== a) reverse(first);
    if (second.nodes[0] !== b) reverse(second);
    const rest = [...second.nodes];
    if (dist(a, b) < EPS) {
        a.outH = b.outH;
        a.smooth = false;
        rest.shift();
    }
    rest.forEach((n) => (n.parent = first));
    first.nodes = [...first.nodes, ...rest];
    return subs.filter((s) => s !== second);
}
