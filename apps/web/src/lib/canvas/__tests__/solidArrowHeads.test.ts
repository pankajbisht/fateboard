// @vitest-environment node
import { Path } from 'fabric';
import { describe, expect, it } from 'vitest';
import '../solidArrowHeads';

const d = 'M 0 0 L 100 0 M 90 -5 L 100 0 L 90 5';
const arrow = (props: Record<string, unknown> = {}) =>
    Object.assign(
        new Path(d, { stroke: '#000000', strokeWidth: 2, fill: '', strokeDashArray: [6, 4] }),
        props,
    );

/** What each ctx.stroke() drew: how many sub-path commands, and with which dashes. */
function strokes(path: Path) {
    const out: [number, number[]][] = [];
    let commands = 0;
    let dash: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
        get: (target, key: string) => {
            if (key === 'beginPath') return () => (commands = 0);
            if (key === 'moveTo' || key === 'lineTo') return () => commands++;
            if (key === 'setLineDash') return (v: number[]) => (dash = [...v]);
            if (key === 'restore') return () => (dash = []); // as a real context does
            if (key === 'stroke') return () => out.push([commands, dash]);
            return key in target ? target[key] : () => {};
        },
    });
    path._render(ctx as unknown as CanvasRenderingContext2D);
    return out;
}

describe('arrowheads of a dashed path stay solid (BUG-207)', () => {
    it.each([
        ['a pen path', { arrowHeads: 1 }],
        ['a connector', { connectorData: { arrow: 'end' } }],
    ])('%s: dashed line, solid head', (_, props) => {
        const path = arrow(props);
        expect(strokes(path)).toEqual([
            [2, [6, 4]],
            [3, []],
        ]);
        expect(path.path).toHaveLength(5);
        expect(path.strokeDashArray).toEqual([6, 4]);
    });

    it('leaves other paths, and a path whose tail is no arrowhead, as one stroke', () => {
        expect(strokes(arrow())).toEqual([[5, [6, 4]]]);
        expect(strokes(arrow({ arrowHeads: 2 }))).toEqual([[5, [6, 4]]]);
    });

    it('writes the head without dashes to SVG', () => {
        const svg = arrow({ arrowHeads: 1 }).toSVG();
        expect(svg.match(/<path /g)).toHaveLength(2);
        expect(svg.match(/stroke-dasharray: 6 4/g)).toHaveLength(1);
        expect(
            arrow()
                .toSVG()
                .match(/<path /g),
        ).toHaveLength(1);
    });
});
