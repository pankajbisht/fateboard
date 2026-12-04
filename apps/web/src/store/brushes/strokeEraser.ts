/**
 * "Whole stroke" eraser engine (moved out of createBrushSlice.ts unchanged, 2026-11-30, so the slice
 * stays under its size ceiling): a PencilBrush that deletes the freehand strokes it touches.
 */
import * as fabric from 'fabric';
import { clamp } from '../brushConfig';
import type { Pt } from './variableWidthBrush';

type Freehand = fabric.FabricObject & { isFreehand?: boolean };

/* ------------------------------------------------------------------ */
/* geometry helpers                                                    */
/* ------------------------------------------------------------------ */

function distToSegment(p: Pt, a: Pt, b: Pt) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function pointInPolygon(p: Pt, poly: Pt[]) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
            inside = !inside;
    }
    return inside;
}

function isStrokeEraseTarget(obj: Freehand) {
    if (!obj || obj.visible === false || obj.selectable === false) return false;
    if (obj.globalCompositeOperation === 'destination-out') return false; // pixel-eraser marks
    // freehand paths, or anything our brushes created this session
    return obj.isFreehand === true || (obj instanceof fabric.Path && !obj.fill);
}

function hitsObject(obj: fabric.FabricObject, pt: Pt, radius: number): boolean {
    const ac = obj.aCoords;
    if (ac) {
        const xs = [ac.tl.x, ac.tr.x, ac.bl.x, ac.br.x];
        const ys = [ac.tl.y, ac.tr.y, ac.bl.y, ac.br.y];
        const m = radius + (obj.strokeWidth || 0);
        if (
            pt.x < Math.min(...xs) - m ||
            pt.x > Math.max(...xs) + m ||
            pt.y < Math.min(...ys) - m ||
            pt.y > Math.max(...ys) + m
        ) {
            return false;
        }
    }
    if (!(obj instanceof fabric.Path) || !Array.isArray(obj.path)) {
        return obj.containsPoint(new fabric.Point(pt.x, pt.y));
    }

    const matrix = obj.calcTransformMatrix();
    const off = obj.pathOffset || { x: 0, y: 0 };
    const scale = Math.max(Math.abs(obj.scaleX || 1), Math.abs(obj.scaleY || 1));
    const tol = radius + ((obj.strokeWidth || 0) / 2) * scale;

    const pts: Pt[] = [];
    for (const cmd of obj.path as unknown as (string | number)[][]) {
        if (cmd.length < 3) continue; // 'Z'
        const p = new fabric.Point(
            Number(cmd[cmd.length - 2]) - off.x,
            Number(cmd[cmd.length - 1]) - off.y,
        ).transform(matrix);
        pts.push({ x: p.x, y: p.y });
    }
    if (!pts.length) return false;

    // filled shapes (ink / calligraphy / filled pen strokes): inside counts as a hit
    if (obj.fill && pts.length > 2 && pointInPolygon(pt, pts)) return true;

    if (Math.hypot(pt.x - pts[0].x, pt.y - pts[0].y) <= tol) return true;
    for (let i = 1; i < pts.length; i++) {
        if (distToSegment(pt, pts[i - 1], pts[i]) <= tol) return true;
    }
    return false;
}

/* ------------------------------------------------------------------ */
/* "Whole stroke" eraser: a brush that deletes what it touches         */
/* ------------------------------------------------------------------ */

export class StrokeEraserBrush extends fabric.PencilBrush {
    onMouseDown(...args: Parameters<fabric.PencilBrush['onMouseDown']>) {
        const r = super.onMouseDown(...args);
        this.eraseAt(args[0]);
        return r;
    }
    onMouseMove(...args: Parameters<fabric.PencilBrush['onMouseMove']>) {
        const r = super.onMouseMove(...args);
        this.eraseAt(args[0]);
        return r;
    }
    // never add a path, only clear the grey preview trail
    _finalizeAndAddPath() {
        const c = this.canvas;
        c.clearContext(c.contextTop);
        c.requestRenderAll();
    }
    eraseAt(pointer: Pt) {
        if (!pointer) return;
        const canvas = this.canvas;
        const radius = Math.max(this.width / 2, 2);
        const hit = canvas
            .getObjects()
            .filter((o) => isStrokeEraseTarget(o) && hitsObject(o, pointer, radius));
        if (!hit.length) return;
        hit.forEach((o) => canvas.remove(o));
        canvas.requestRenderAll();
    }
}
