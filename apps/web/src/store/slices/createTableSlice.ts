/**
 * Tables (2026-12-02): add one, edit its cells in place, change its rows, columns and looks. The object itself is
 * `lib/table/tableGroup` (Fabric is the source of truth); `tableInfo` mirrors the selected table for the Text panel.
 * - First click selects the table, the next one chooses a cell (`__cell`), a double-click types in it. The text
 *   tools and the palette work on the chosen cell, else on the whole table (`lib/textTargets`, `collectPaintTargets`).
 * - Binds itself to every new canvas (store subscription), so the canvas slice does not have to.
 */
import * as fabric from 'fabric';
import type { SliceCreator } from '../types';
import { creationScaleOf } from '@/lib/canvas/creationScale';
import { baseTransform, canvasPxPerCss } from '@/lib/canvas/deepZoom';
import { BRAND } from '@/lib/theme';
import { closeShapeTextEditor, openShapeTextEditor } from '@/lib/utils/shapeTextEditor';
import type { TextShapeGroup } from '@/lib/utils/textShape.types';
import {
    TABLE_LIMITS,
    applyTableChange,
    buildTable,
    cellAt,
    cellCorners,
    cellText,
    isTable,
    layoutTable,
    layoutTableLive,
    tablePaintTargets,
    tableTexts,
    type TableCell,
    type TableChange,
    type TableGroup,
} from '@/lib/table/tableGroup';

export type TableInfo = {
    rows: number;
    cols: number;
    header: boolean;
    cell: TableCell | null;
    /** Width of the chosen cell's column, scene px. */
    colWidth: number;
    fill: string;
    lineColor: string;
    lineWidth: number;
};

export interface TableSlice {
    /** The selected table, for the Text panel; null = none. */
    tableInfo: TableInfo | null;
    /** A new table in the middle of the view. */
    addTable: (rows?: number, cols?: number) => boolean;
    /** Change the selected table. `history: false` = preview (slider drag). */
    changeTable: (change: TableChange, opts?: { history?: boolean }) => boolean;
    /** Type in a cell; Tab / Shift + Tab go on to the next / previous one. */
    editTableCell: (table: fabric.FabricObject, cell: TableCell | null) => boolean;
    bindTables: (canvas: fabric.Canvas) => () => void;
}

type Peers = TableSlice & {
    canvas?: fabric.Canvas | null;
    activeTool?: string;
    boardMode?: 'design' | 'whiteboard' | null;
    pageWidth?: number;
    pageHeight?: number;
    setActiveTool?: (tool: string) => void;
    saveState?: (immediate?: boolean) => void;
    updateFromFabric?: (o?: fabric.FabricObject) => void;
};
type Handler = { target?: fabric.FabricObject };

const colorOf = (v: unknown) => (typeof v === 'string' ? v : '');

export const createTableSlice: SliceCreator<TableSlice> = (set, get, store) => {
    const peers = () => get() as Peers;
    const selected = (): TableGroup | null => {
        const o = peers().canvas?.getActiveObject();
        return isTable(o) ? o : null;
    };

    /** The panel's mirror, and the text controls (they re-read the selection on this event). */
    const sync = () => {
        const t = selected();
        const d = t?.tableData;
        const rect = t && tablePaintTargets(t, 'fill')[0];
        const tableInfo: TableInfo | null =
            t && d && rect
                ? {
                      rows: d.rows.length,
                      cols: d.cols.length,
                      header: d.header,
                      cell: t.__cell ?? null,
                      colWidth: d.cols[t.__cell?.col ?? 0] ?? 0,
                      fill: colorOf(rect.fill),
                      lineColor: colorOf(rect.stroke),
                      lineWidth: rect.strokeWidth,
                  }
                : null;
        if (!tableInfo && !get().tableInfo) return;
        set({ tableInfo }, false, 'table/sync');
        const text = t && tableTexts(t)[0];
        if (text)
            peers().canvas?.fire('text:selection:changed', {
                target: text as unknown as fabric.IText,
            });
    };

    /** The panel and the X / Y / W / H bar (a table sizes itself to its cells). */
    const showSize = () => {
        sync();
        const t = selected();
        if (t) peers().updateFromFabric?.(t);
    };

    const chooseCell = (t: TableGroup, cell: TableCell | null) => {
        t.__cell = cell;
        t.canvas?.requestRenderAll();
        sync();
    };

    const commit = () => {
        peers().canvas?.requestRenderAll();
        peers().saveState?.();
        showSize();
    };

    let unbind: (() => void) | null = null;
    store?.subscribe?.((s: Peers, prev: Peers) => {
        if (s.canvas === prev.canvas) return;
        unbind?.();
        unbind = s.canvas ? get().bindTables(s.canvas) : null;
    });

    return {
        tableInfo: null,

        addTable: (rows = 3, cols = 3) => {
            const { canvas } = peers();
            if (!canvas) return false;
            if (peers().activeTool !== 'select') peers().setActiveTool?.('select');
            const table = buildTable(rows, cols, creationScaleOf(peers()), canvas.getVpCenter());
            canvas.add(table); // object:added → history + autosave
            canvas.setActiveObject(table);
            canvas.requestRenderAll();
            sync();
            return true;
        },

        changeTable: (change, opts = {}) => {
            const t = selected();
            if (!t || t._locked) return false;
            closeShapeTextEditor(true); // the typed words are kept first
            if (!applyTableChange(t, change)) return false;
            const { rows, cols } = t.tableData;
            const c = t.__cell;
            if (c && (c.row >= rows.length || c.col >= cols.length)) t.__cell = null;
            if (opts.history === false) t.canvas?.requestRenderAll();
            else commit();
            return true;
        },

        editTableCell: (object, cell) => {
            const { canvas } = peers();
            if (!canvas || !cell || !isTable(object) || object._locked) return false;
            closeShapeTextEditor(true);
            const text = cellText(object, cell);
            if (!text) return false;
            if (canvas.getActiveObject() !== object) canvas.setActiveObject(object);
            chooseCell(object, cell);
            const next = (step: 1 | -1) => {
                const n = object.tableData.cols.length;
                const i = cell.row * n + cell.col + step;
                if (i < 0) return;
                closeShapeTextEditor(true);
                // Tab in the last cell adds a row, like Word and Docs
                if (i >= n * object.tableData.rows.length) {
                    if (object.tableData.rows.length >= TABLE_LIMITS.row) return;
                    applyTableChange(object, { type: 'insert', axis: 'row', at: Infinity });
                    commit();
                }
                get().editTableCell(object, { row: Math.floor(i / n), col: i % n });
            };
            openShapeTextEditor(canvas, object as unknown as TextShapeGroup, {
                label: 'Table cell',
                getText: () => text,
                fit: () => layoutTable(object),
                center: () => new fabric.Point(0, 0).transform(text.calcTransformMatrix()),
                onTab: (back) => next(back ? -1 : 1),
                onEnd: (changed) => {
                    if (changed) commit();
                },
            });
            return true;
        },

        bindTables: (canvas) => {
            let before: unknown = null; // what was selected when the pointer went down
            const choosing = () => peers().activeTool === 'select';
            const onSelection = () => {
                canvas.getObjects().forEach((o) => {
                    if (isTable(o) && o.__cell && canvas.getActiveObject() !== o) o.__cell = null;
                });
                sync();
            };
            const onRender = ({ ctx }: { ctx: CanvasRenderingContext2D }) => {
                const t = get().tableInfo?.cell ? selected() : null;
                if (!t?.__cell || ctx.canvas !== canvas.getElement()) return; // never in an export
                const corners = cellCorners(t, t.__cell).map((p) =>
                    p.transform(canvas.viewportTransform),
                );
                ctx.save();
                ctx.setTransform(...baseTransform(canvas));
                ctx.beginPath();
                corners.forEach((p) => ctx.lineTo(p.x, p.y));
                ctx.closePath();
                ctx.lineWidth = 2 * canvasPxPerCss(canvas);
                ctx.strokeStyle = BRAND.primary;
                ctx.stroke();
                ctx.restore();
            };
            const offs = [
                canvas.on('mouse:down:before', () => {
                    before = canvas.getActiveObject();
                }),
                canvas.on('mouse:up', ({ e, target, isClick, scenePoint }) => {
                    if (!isClick || (e as MouseEvent).button || !choosing()) return;
                    if (isTable(target) && target === before)
                        chooseCell(target, cellAt(target, scenePoint));
                }),
                canvas.on('mouse:dblclick', ({ target, scenePoint }) => {
                    if (choosing() && isTable(target))
                        get().editTableCell(target, cellAt(target, scenePoint));
                }),
                canvas.on('selection:created', onSelection),
                canvas.on('selection:updated', onSelection),
                canvas.on('selection:cleared', onSelection),
                canvas.on('object:scaling', ({ target }: Handler) => {
                    if (isTable(target)) layoutTableLive(target);
                }),
                canvas.on('object:modified', ({ target }: Handler) => {
                    if (!isTable(target)) return;
                    if (target.scaleX !== 1 || target.scaleY !== 1) layoutTable(target);
                    showSize();
                }),
                // a cell saved while it was typed in is hidden under the editor: show it again
                canvas.on('object:added', ({ target }: Handler) => {
                    if (isTable(target))
                        tableTexts(target).forEach((x) => !x.opacity && x.set({ opacity: 1 }));
                }),
                canvas.on('after:render', onRender),
            ];
            return () => offs.forEach((off) => off());
        },
    };
};
