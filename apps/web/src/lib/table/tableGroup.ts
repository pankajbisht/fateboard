/**
 * A table on the page (2026-12-02): one Fabric group with a rectangle and a text box per cell. `tableData` (in
 * CUSTOM_PROPS) holds the structure only; the words and the looks are the children's own props, so a table saves,
 * copies, exports and un-groups like anything else. Children: all cell rectangles row by row, then all cell texts in
 * the same order. Everything is laid out in place by `layoutTable`. No store import (BUG-048).
 */
import * as fabric from 'fabric';

export type TableCell = { row: number; col: number };
export type TableData = {
    v: 1;
    /** Column widths, scene px. */
    cols: number[];
    /** Smallest row heights; a row grows with its text. */
    rows: number[];
    header: boolean;
    /** Space between a cell's edge and its text. */
    pad: number;
};
export type TableGroup = fabric.Group & {
    tableData: TableData;
    _locked?: boolean;
    /** Runtime: the chosen cell (text tools and colours then work on it alone). */
    __cell?: TableCell | null;
};
export type TableAxis = 'row' | 'col';
export type TableChange =
    | { type: 'insert'; axis: TableAxis; at: number }
    | { type: 'delete'; axis: TableAxis; at: number }
    | { type: 'count'; axis: TableAxis; n: number }
    | { type: 'size'; axis: TableAxis; at: number; value: number }
    | { type: 'header'; on: boolean }
    | { type: 'line'; color?: string; width?: number }
    | { type: 'fill'; color: string };

export const TABLE_LIMITS = { row: 30, col: 12, minSize: 10 };
const PAPER = '#ffffff';
const HEADER_FILL = '#e2e8f0';
const INK = '#111827';
const LINE = '#94a3b8';

const isSizes = (v: unknown): v is number[] =>
    Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === 'number' && n > 0);

/** A group whose data and children still fit together. */
export function isTable(o: unknown): o is TableGroup {
    const g = o as TableGroup | null | undefined;
    const d = g?.tableData;
    return (
        g instanceof fabric.Group &&
        !!d &&
        isSizes(d.cols) &&
        isSizes(d.rows) &&
        g.getObjects().length === 2 * d.cols.length * d.rows.length
    );
}

type Parts = { rects: fabric.Rect[]; texts: fabric.Textbox[] };
const partsOf = (t: TableGroup): Parts => {
    const kids = t.getObjects();
    const n = kids.length / 2;
    return { rects: kids.slice(0, n) as fabric.Rect[], texts: kids.slice(n) as fabric.Textbox[] };
};
const indexOf = (d: TableData, c: TableCell) => c.row * d.cols.length + c.col;

export const cellText = (t: TableGroup, c: TableCell): fabric.Textbox | undefined =>
    partsOf(t).texts[indexOf(t.tableData, c)];
const cellRect = (t: TableGroup, c: TableCell) => partsOf(t).rects[indexOf(t.tableData, c)];

/** The texts the text tools style: the chosen cell's, else every cell's. */
export function tableTexts(t: TableGroup): fabric.Textbox[] {
    const one = t.__cell && cellText(t, t.__cell);
    return one ? [one] : partsOf(t).texts;
}

/** What the palette paints: fill = the chosen cell or every cell, stroke = the lines. Never the words. */
export function tablePaintTargets(t: TableGroup, paint: 'fill' | 'stroke'): fabric.Rect[] {
    const one = paint === 'fill' && t.__cell && cellRect(t, t.__cell);
    return one ? [one] : partsOf(t).rects;
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** Wrap a cell's text to its width; a word wider than the cell is broken. */
function wrap(text: fabric.Textbox, width: number) {
    text.set({ splitByGrapheme: false, width });
    text.initDimensions();
    if (text.width <= width + 0.5) return;
    text.set({ splitByGrapheme: true, width });
    text.initDimensions();
}

/**
 * Puts every cell in its place, rows grown to their text, the top-left corner staying where it is. A scaled table
 * takes the scale into its columns and rows, so the words keep their size.
 */
export function layoutTable(t: TableGroup) {
    const { rects, texts } = partsOf(t);
    const corner = t.getPointByOrigin('left', 'top');
    const [sx, sy] = [Math.abs(t.scaleX || 1), Math.abs(t.scaleY || 1)];
    if (Math.abs(sx - 1) > 1e-6 || Math.abs(sy - 1) > 1e-6) {
        const d = t.tableData;
        t.tableData = {
            ...d,
            cols: d.cols.map((w) => Math.max(TABLE_LIMITS.minSize, w * sx)),
            rows: d.rows.map((_, r) =>
                Math.max(TABLE_LIMITS.minSize, rects[r * d.cols.length]!.height * sy),
            ),
        };
        t.set({ scaleX: 1, scaleY: 1 });
    }
    const { cols, rows, pad } = t.tableData;
    texts.forEach((text, i) => {
        text.set({ scaleX: 1, scaleY: 1 });
        wrap(text, Math.max(1, cols[i % cols.length]! - 2 * pad));
    });
    const heights = rows.map((min, r) =>
        Math.max(min, ...cols.map((_, c) => (texts[r * cols.length + c]!.height || 0) + 2 * pad)),
    );
    const line = rects[0]!.strokeWidth || 0;
    const [width, height] = [sum(cols), sum(heights)];
    let y = -height / 2;
    heights.forEach((h, r) => {
        let x = -width / 2;
        cols.forEach((w, c) => {
            const i = r * cols.length + c;
            const centre = {
                originX: 'center',
                originY: 'center',
                left: x + w / 2,
                top: y + h / 2,
            };
            rects[i]!.set({ ...centre, width: w, height: h, dirty: true });
            texts[i]!.set({ ...centre, dirty: true });
            x += w;
        });
        y += h;
    });
    t.set({ width: width + line, height: height + line, dirty: true });
    t.setPositionByOrigin(corner, 'left', 'top');
    t.setCoords();
}

/** While a handle is dragged: the words keep their shape; rows grow when the handle is let go. */
export function layoutTableLive(t: TableGroup) {
    const { cols, pad } = t.tableData;
    const [sx, sy] = [Math.abs(t.scaleX || 1), Math.abs(t.scaleY || 1)];
    partsOf(t).texts.forEach((text, i) => {
        text.set({ scaleX: 1 / sx, scaleY: 1 / sy, dirty: true });
        wrap(text, Math.max(1, cols[i % cols.length]! * sx - 2 * pad));
    });
    t.set('dirty', true);
}

const newRect = (like?: fabric.Rect) =>
    new fabric.Rect({
        originX: 'center',
        originY: 'center',
        fill: like?.fill ?? PAPER,
        stroke: like?.stroke ?? LINE,
        strokeWidth: like?.strokeWidth ?? 1,
    });

const newText = (fontSize: number, like?: fabric.Textbox) =>
    new fabric.Textbox('', {
        originX: 'center',
        originY: 'center',
        fontSize: like?.fontSize ?? fontSize,
        fontFamily: like?.fontFamily ?? 'Arial',
        fontWeight: like?.fontWeight ?? 'normal',
        fontStyle: like?.fontStyle ?? 'normal',
        underline: like?.underline ?? false,
        textAlign: like?.textAlign ?? 'left',
        lineHeight: like?.lineHeight ?? 1.16,
        charSpacing: like?.charSpacing ?? 0,
        fill: like?.fill ?? INK,
    });

/** A new table centred on a scene point; `k` = the creation scale (lib/canvas/creationScale). */
export function buildTable(rows: number, cols: number, k: number, at: fabric.XY): TableGroup {
    const n = rows * cols;
    const line = Math.max(1, Math.round(k));
    const rects = Array.from(
        { length: n },
        () => newRect().set({ strokeWidth: line }) as fabric.Rect,
    );
    const texts = Array.from({ length: n }, () => newText(18 * k));
    const table = new fabric.Group([...rects, ...texts], {
        originX: 'center',
        originY: 'center',
        layoutManager: new fabric.LayoutManager(new fabric.FixedLayout()),
    }) as TableGroup;
    table.tableData = {
        v: 1,
        cols: Array<number>(cols).fill(160 * k),
        rows: Array<number>(rows).fill(44 * k),
        header: false,
        pad: 10 * k,
    };
    table.set({ name: 'Table' } as Partial<fabric.FabricObject>);
    applyHeader(table, true);
    layoutTable(table);
    table.setPositionByOrigin(new fabric.Point(at.x, at.y), 'center', 'center');
    table.setCoords();
    return table;
}

function applyHeader(t: TableGroup, on: boolean) {
    const { rects, texts } = partsOf(t);
    const n = t.tableData.cols.length;
    for (let c = 0; c < n; c++) {
        rects[c]!.set({ fill: on ? HEADER_FILL : (rects[n + c]?.fill ?? PAPER) });
        texts[c]!.set({ fontWeight: on ? 'bold' : 'normal' });
    }
    t.tableData = { ...t.tableData, header: on };
}

/** New children in a new order; the fixed layout leaves everything else to `layoutTable`. */
function setParts(t: TableGroup, rects: fabric.Rect[], texts: fabric.Textbox[]) {
    const next: fabric.FabricObject[] = [...rects, ...texts];
    if (!(t.layoutManager?.strategy instanceof fabric.FixedLayout))
        t.layoutManager = new fabric.LayoutManager(new fabric.FixedLayout());
    const old = t.getObjects();
    t.remove(...old.filter((o) => !next.includes(o)));
    t.add(...next.filter((o) => !old.includes(o)));
    (t as unknown as { _objects: fabric.FabricObject[] })._objects = next;
}

function insertLine(t: TableGroup, axis: TableAxis, wanted: number): boolean {
    const { cols, rows, header } = t.tableData;
    const sizes = axis === 'row' ? rows : cols;
    if (sizes.length >= TABLE_LIMITS[axis]) return false;
    // nothing goes above the header row
    const at = Math.min(sizes.length, Math.max(axis === 'row' && header ? 1 : 0, wanted));
    // looks like its neighbour, but a row under the header looks like a body row
    const like =
        axis === 'row' && header && at === 1 ? (rows.length > 1 ? 1 : -1) : Math.max(0, at - 1);
    const { rects, texts } = partsOf(t);
    const base = texts[0]!.fontSize;
    const grow = <T>(list: T[], make: (like?: T) => T): T[] => {
        const grid = rows.map((_, r) => list.slice(r * cols.length, (r + 1) * cols.length));
        if (axis === 'row')
            grid.splice(
                at,
                0,
                cols.map((_, c) => make(grid[like]?.[c])),
            );
        else grid.forEach((line) => line.splice(at, 0, make(line[like])));
        return grid.flat();
    };
    const line = { stroke: rects[0]!.stroke, strokeWidth: rects[0]!.strokeWidth };
    const nextRects = grow(rects, (r) => newRect(r).set(line) as fabric.Rect);
    setParts(
        t,
        nextRects,
        grow(texts, (x) => newText(base, x)),
    );
    const size = sizes[Math.max(0, like)]!;
    const next = [...sizes.slice(0, at), size, ...sizes.slice(at)];
    t.tableData = { ...t.tableData, ...(axis === 'row' ? { rows: next } : { cols: next }) };
    return true;
}

function deleteLine(t: TableGroup, axis: TableAxis, at: number): boolean {
    const { cols, rows, header } = t.tableData;
    const sizes = axis === 'row' ? rows : cols;
    if (sizes.length < 2 || at < 0 || at >= sizes.length) return false;
    const keep = (_: unknown, i: number) =>
        (axis === 'row' ? Math.floor(i / cols.length) : i % cols.length) !== at;
    const { rects, texts } = partsOf(t);
    setParts(t, rects.filter(keep), texts.filter(keep));
    const next = sizes.filter((_, i) => i !== at);
    t.tableData = {
        ...t.tableData,
        ...(axis === 'row' ? { rows: next, header: header && at !== 0 } : { cols: next }),
    };
    return true;
}

/** One change to a table; false = nothing changed. */
export function applyTableChange(t: TableGroup, change: TableChange): boolean {
    const d = t.tableData;
    let changed = true;
    if (change.type === 'insert') changed = insertLine(t, change.axis, change.at);
    else if (change.type === 'delete') changed = deleteLine(t, change.axis, change.at);
    else if (change.type === 'count') {
        const size = () => (change.axis === 'row' ? t.tableData.rows : t.tableData.cols).length;
        const n = Math.round(Math.min(TABLE_LIMITS[change.axis], Math.max(1, change.n)));
        changed = size() !== n;
        while (size() < n && insertLine(t, change.axis, size()));
        while (size() > n && deleteLine(t, change.axis, size() - 1));
    } else if (change.type === 'size') {
        const key = change.axis === 'row' ? 'rows' : 'cols';
        const value = Math.max(TABLE_LIMITS.minSize, change.value);
        changed = d[key][change.at] !== undefined && Number.isFinite(value);
        if (changed)
            t.tableData = { ...d, [key]: d[key].map((s, i) => (i === change.at ? value : s)) };
    } else if (change.type === 'header') {
        changed = d.header !== change.on;
        if (changed) applyHeader(t, change.on);
    } else if (change.type === 'line')
        tablePaintTargets(t, 'stroke').forEach((r) =>
            r.set({
                ...(change.color === undefined ? {} : { stroke: change.color }),
                ...(change.width === undefined ? {} : { strokeWidth: Math.max(0, change.width) }),
            }),
        );
    else tablePaintTargets(t, 'fill').forEach((r) => r.set({ fill: change.color }));
    if (changed) layoutTable(t);
    return changed;
}

/** The cell under a scene point. */
export function cellAt(t: TableGroup, scene: fabric.XY): TableCell | null {
    const p = new fabric.Point(scene.x, scene.y).transform(
        fabric.util.invertTransform(t.calcTransformMatrix()),
    );
    const i = partsOf(t).rects.findIndex(
        (r) => Math.abs(p.x - r.left) <= r.width / 2 && Math.abs(p.y - r.top) <= r.height / 2,
    );
    const n = t.tableData.cols.length;
    return i < 0 ? null : { row: Math.floor(i / n), col: i % n };
}

/** A cell's corners on the page (scene px), for the highlight. */
export function cellCorners(t: TableGroup, c: TableCell): fabric.Point[] {
    const r = cellRect(t, c);
    if (!r) return [];
    const m = t.calcTransformMatrix();
    const [w, h] = [r.width / 2, r.height / 2];
    return [
        [-w, -h],
        [w, -h],
        [w, h],
        [-w, h],
    ].map(([x, y]) => new fabric.Point(r.left + x!, r.top + y!).transform(m));
}
