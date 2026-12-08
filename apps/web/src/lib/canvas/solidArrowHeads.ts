/**
 * Arrowheads are the last sub-paths (`M p1 L tip L p2`) of a Pen path or connector, so a dash pattern
 * would dash them too (BUG-207). This draws the line with its dashes and the heads solid, on the board,
 * in pictures and in SVG. The object stays one `fabric.Path`.
 */
import { Path } from 'fabric';

type Arrow = Path & { arrowHeads?: number; connectorData?: { arrow?: string } };

/** How many trailing commands are arrowheads; 0 when the path has none (or was edited since). */
function headCommands(path: Arrow): number {
    if (!path.strokeDashArray?.length) return 0;
    const arrow = path.connectorData?.arrow;
    const heads = path.connectorData
        ? arrow === 'both'
            ? 2
            : arrow === 'none'
              ? 0
              : 1
        : (path.arrowHeads ?? 0);
    const from = path.path.length - heads * 3;
    if (!heads || from < 2) return 0;
    const isHeads = path.path.slice(from).every((c, i) => c[0] === (i % 3 === 0 ? 'M' : 'L'));
    return isHeads ? heads * 3 : 0;
}

/** Runs `draw` for the dashed line, then for the solid heads, and restores the path. */
function inTwoParts(path: Arrow, tail: number, draw: (head: boolean) => void) {
    const { path: all, strokeDashArray: dash } = path;
    try {
        path.path = all.slice(0, -tail) as Path['path'];
        draw(false);
        path.path = all.slice(-tail) as Path['path'];
        path.strokeDashArray = null;
        draw(true);
    } finally {
        path.path = all;
        path.strokeDashArray = dash;
    }
}

const proto = Path.prototype as unknown as {
    _renderStroke: (this: Arrow, ctx: CanvasRenderingContext2D) => void;
    _renderPathCommands: (this: Arrow, ctx: CanvasRenderingContext2D) => void;
    toSVG: (this: Arrow, reviver?: unknown) => string;
};
const { _renderStroke: stroke, toSVG } = proto;

proto._renderStroke = function (ctx) {
    const tail = headCommands(this);
    if (!tail) return stroke.call(this, ctx);
    inTwoParts(this, tail, () => {
        this._renderPathCommands(ctx);
        stroke.call(this, ctx);
    });
    this._renderPathCommands(ctx); // the caller may still paint this path
};

proto.toSVG = function (reviver) {
    const tail = headCommands(this);
    if (!tail) return toSVG.call(this, reviver);
    let svg = '';
    inTwoParts(this, tail, (head) => {
        const part = toSVG.call(this, reviver);
        svg += head ? part.replace(/ id="[^"]*"/g, '') : part;
    });
    return svg;
};
