/**
 * The Text tool (key T) on one canvas, like Figma / Illustrator: a click starts a text there, a drag sets the box
 * width, a click on a text (or a text shape) edits it, Escape goes back to Select. Used by `createTextSlice` while
 * `activeTool === 'text'`. No store import (BUG-048).
 */
import type { Canvas, FabricObject } from 'fabric';
import { findNoteTarget } from '@/lib/notes/noteTargets';
import { isTextFloatTarget } from '@/lib/textTargets';
import { screenScale } from '@/lib/canvas/screenScale';
import { BRAND } from '@/lib/theme';
import {
    isPrimary,
    keyIsNotOurs,
    scenePointOf,
    withSceneContext,
    type Pointer,
} from '../drawingTools/shared';

type Pt = { x: number; y: number };

/** A pointer that moved less than this (screen px) is a click. */
const DRAG_PX = 8;

export function attachTextTool(
    canvas: Canvas,
    actions: {
        /** `boxWidth` (scene px) only after a drag; `at` is then the top-left corner of the box. */
        place: (at: Pt, boxWidth?: number) => void;
        edit: (target: FabricObject, e: Pointer['e']) => void;
        toSelect: () => void;
    },
): () => void {
    let start: Pt | null = null;
    const clearPreview = () => withSceneContext(canvas, () => undefined);

    const onDown = (opt: Pointer) => {
        if (isPrimary(opt)) start = scenePointOf(opt);
    };
    const onMove = (opt: Pointer) => {
        const p = scenePointOf(opt);
        const from = start;
        if (!from || !p) return;
        withSceneContext(canvas, (ctx) => {
            ctx.lineWidth = 1 / Math.max(screenScale(canvas), 1e-6);
            ctx.strokeStyle = BRAND.primary;
            ctx.strokeRect(from.x, from.y, p.x - from.x, p.y - from.y);
        });
    };
    const onUp = (opt: Pointer) => {
        const from = start;
        const p = scenePointOf(opt) ?? from;
        start = null;
        if (!from || !p) return;
        clearPreview();
        const width = Math.abs(p.x - from.x);
        if (width * screenScale(canvas) >= DRAG_PX)
            return actions.place({ x: Math.min(from.x, p.x), y: Math.min(from.y, p.y) }, width);
        const hit = findNoteTarget(canvas, from) as (FabricObject & { _locked?: boolean }) | null;
        if (hit && !hit._locked && isTextFloatTarget(hit)) actions.edit(hit, opt.e);
        else actions.place(from);
    };
    const onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || keyIsNotOurs(e)) return;
        actions.toSelect();
    };

    const offs = [
        canvas.on('mouse:down', onDown as never),
        canvas.on('mouse:move', onMove as never),
        canvas.on('mouse:up', onUp as never),
    ];
    window.addEventListener('keydown', onKey);
    return () => {
        if (start) clearPreview(); // left mid-drag
        offs.forEach((off) => off());
        window.removeEventListener('keydown', onKey);
    };
}
