import { describe, expect, it } from 'vitest';
import { arrangeNodes } from '../arrange';
import { layerNodes } from '../layers';

const edge = (s: string) => ({ from: s[0], to: s[1] });

describe('layerNodes', () => {
    it('puts a node after its latest parent', () => {
        expect(layerNodes(['a', 'b', 'c', 'd'], ['ab', 'bc', 'ac', 'cd'].map(edge))).toEqual([
            ['a'],
            ['b'],
            ['c'],
            ['d'],
        ]);
    });

    it('a loop back ("try again") does not push its nodes apart', () => {
        expect(layerNodes(['a', 'b', 'c', 'd'], ['ab', 'bc', 'cb', 'cd'].map(edge))).toEqual([
            ['a'],
            ['b'],
            ['c'],
            ['d'],
        ]);
        expect(layerNodes(['a', 'b'], ['ab', 'ba'].map(edge))).toEqual([['a'], ['b']]); // no root
    });

    it('orders a layer like its parents, so lines do not cross', () => {
        const layers = layerNodes(['r', 'x', 'y', 'p', 'q'], ['rx', 'ry', 'xq', 'yp'].map(edge));
        expect(layers[2]).toEqual(['q', 'p']);
    });
});

describe('arrangeNodes', () => {
    const node = (id: string, x: number, y: number) => ({ id, x, y, width: 100, height: 40 });

    it('keeps the middle, leaves unjoined nodes out, and a second run changes nothing', () => {
        const nodes = [
            node('a', 0, 0),
            node('b', 300, 20),
            node('c', 90, 200),
            node('z', 900, 900),
        ];
        const edges = ['ab', 'ac'].map(edge);
        const first = arrangeNodes(nodes, edges, 'down');
        expect(first.has('z')).toBe(false);
        const [a, b, c] = ['a', 'b', 'c'].map((id) => first.get(id)!);
        expect(b.y).toBe(c.y);
        expect(a.y).toBeLessThan(b.y);
        expect(a.x).toBe((b.x + c.x) / 2);
        expect((a.y + b.y) / 2).toBe(100);

        const moved = nodes.map((n) => ({ ...n, ...first.get(n.id) }));
        expect(arrangeNodes(moved, edges, 'down')).toEqual(first);
    });

    it('left to right, and nothing joined = nothing moves', () => {
        const at = arrangeNodes([node('a', 0, 0), node('b', 0, 100)], [edge('ab')], 'right');
        expect(at.get('a')!.x).toBeLessThan(at.get('b')!.x);
        expect(at.get('a')!.y).toBe(at.get('b')!.y);
        expect(arrangeNodes([node('a', 0, 0)], [], 'down').size).toBe(0);
    });
});
