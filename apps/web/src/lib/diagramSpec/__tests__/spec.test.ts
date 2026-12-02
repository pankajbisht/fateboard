// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_NODES, layoutDiagram, parseDiagramSpec } from '../spec';

describe('diagram spec (PLATFORMS §10.3)', () => {
    it('repairs what it can and says what it dropped', () => {
        const { spec, errors } = parseDiagramSpec({
            nodes: [
                { id: 'a', text: 'Start' },
                { id: 'a' },
                { label: 'B', shape: 'diamond', color: '#FF0000' },
            ],
            edges: [
                { from: 'a', to: 'n3' },
                { from: 'a', to: 'zzz' },
                { from: 'a', to: 'a' },
            ],
            direction: 'right',
        });
        expect(spec.nodes.map((n) => [n.id, n.text, n.shape])).toEqual([
            ['a', 'Start', 'rounded'],
            ['n3', 'B', 'diamond'],
        ]);
        expect(spec.nodes[1].color).toBe('#ff0000');
        expect(spec.edges).toEqual([{ from: 'a', to: 'n3', style: 'elbow' }]);
        expect(spec.direction).toBe('right');
        expect(errors).toHaveLength(3);
    });

    it('caps the size and needs at least one node', () => {
        const big = parseDiagramSpec({
            nodes: Array.from({ length: MAX_NODES + 5 }, (_, i) => ({ id: `n${i}` })),
        });
        expect(big.spec.nodes).toHaveLength(MAX_NODES);
        expect(parseDiagramSpec(null).errors).toContain('the spec has no nodes');
    });

    it('lays out a flow top-down in layers; given positions stay', () => {
        const { spec } = parseDiagramSpec({
            nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'fixed', x: 5, y: 6 }],
            edges: [
                { from: 'a', to: 'b' },
                { from: 'a', to: 'c' },
            ],
        });
        const at = layoutDiagram(spec, { x: 0, y: 0 });
        expect(at.get('fixed')).toEqual({ x: 5, y: 6 });
        expect(at.get('b')!.y).toBeGreaterThan(at.get('a')!.y);
        expect(at.get('b')!.y).toBe(at.get('c')!.y);
        expect(at.get('b')!.x).not.toBe(at.get('c')!.x);
    });
});
