/** Paints the snap guides over the board, in CSS-pixel screen space (moved out of createNotebookSlice, 2026-12-03). */
import type * as fabric from 'fabric';
import type { Guide } from './snapLines';

// Industry-standard snap colour (Figma red). Magenta '#FF00FF'-style is the Illustrator / Canva look.
const GUIDE_COLOR = '#F24822';
const GRID_GUIDE_COLOR = 'rgba(242, 72, 34, 0.45)';
const GUIDE_MARK_SIZE = 3;

/** Equal gaps: a line with end marks and the distance in page px. */
function paintGaps(ctx: CanvasRenderingContext2D, vpt: fabric.TMat2D, guides: readonly Guide[]) {
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const g of guides) {
        if (g.kind !== 'gap' || g.from === null || g.to === null) continue;
        const along = g.axis === 'x';
        const at = (v: number, horizontal: boolean) =>
            Math.round(v * vpt[0] + (horizontal ? vpt[4] : vpt[5])) + 0.5;
        const [a, b, c] = [at(g.from, along), at(g.to, along), at(g.pos, !along)];
        const path = new Path2D();
        const line = (u1: number, v1: number, u2: number, v2: number) => {
            path.moveTo(...((along ? [u1, v1] : [v1, u1]) as [number, number]));
            path.lineTo(...((along ? [u2, v2] : [v2, u2]) as [number, number]));
        };
        line(a, c, b, c);
        line(a, c - 4, a, c + 4);
        line(b, c - 4, b, c + 4);
        ctx.strokeStyle = GUIDE_COLOR;
        ctx.stroke(path);
        const text = String(Math.round(g.to - g.from));
        const [x, y] = along ? [(a + b) / 2, c - 12] : [c + 16, (a + b) / 2];
        const w = ctx.measureText(text).width + 8;
        ctx.fillStyle = GUIDE_COLOR;
        ctx.fillRect(x - w / 2, y - 8, w, 16);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, x, y);
    }
}

export function paintGuides(
    ctx: CanvasRenderingContext2D,
    canvas: fabric.Canvas,
    guides: readonly Guide[],
): void {
    if (guides.length === 0) return;

    const vpt = canvas.viewportTransform;
    const zoom = vpt[0];
    const width = canvas.getWidth();
    const height = canvas.getHeight();

    const objectPath = new Path2D();
    const gridPath = new Path2D();
    const marks = new Path2D();

    const addMark = (x: number, y: number) => {
        marks.moveTo(x - GUIDE_MARK_SIZE, y - GUIDE_MARK_SIZE);
        marks.lineTo(x + GUIDE_MARK_SIZE, y + GUIDE_MARK_SIZE);
        marks.moveTo(x - GUIDE_MARK_SIZE, y + GUIDE_MARK_SIZE);
        marks.lineTo(x + GUIDE_MARK_SIZE, y - GUIDE_MARK_SIZE);
    };

    for (const guide of guides) {
        if (guide.kind === 'gap') continue; // below: with their length
        const path = guide.kind === 'grid' ? gridPath : objectPath;

        if (guide.axis === 'x') {
            const x = Math.round(guide.pos * zoom + vpt[4]) + 0.5;
            const y0 = guide.from === null ? 0 : guide.from * zoom + vpt[5];
            const y1 = guide.to === null ? height : guide.to * zoom + vpt[5];
            path.moveTo(x, y0);
            path.lineTo(x, y1);
            if (guide.kind === 'object') {
                addMark(x, y0);
                addMark(x, y1);
            }
        } else {
            const y = Math.round(guide.pos * zoom + vpt[5]) + 0.5;
            const x0 = guide.from === null ? 0 : guide.from * zoom + vpt[4];
            const x1 = guide.to === null ? width : guide.to * zoom + vpt[4];
            path.moveTo(x0, y);
            path.lineTo(x1, y);
            if (guide.kind === 'object') {
                addMark(x0, y);
                addMark(x1, y);
            }
        }
    }

    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = GRID_GUIDE_COLOR;
    ctx.stroke(gridPath);

    ctx.setLineDash([]);
    ctx.strokeStyle = GUIDE_COLOR;
    ctx.stroke(objectPath);
    ctx.stroke(marks);
    paintGaps(ctx, vpt, guides);
}
