import type { Canvas, FabricObject } from 'fabric';
import { toFabricGradient, type GradientFill, type ShadowStyle } from '@/lib/fillStyle';
import { PAINT_DEFAULTS, hasStroke, paintTargets } from '@/lib/paintToggle';
import {
    EMPTY_STACK,
    MAX_PAINTS,
    cleanStack,
    stackOf,
    stackSupport,
    type PaintLayer,
    type PaintStack,
    type StrokeLayer,
} from '@/lib/paintStack';
import type { SliceCreator } from '../types';

type ApplyOpts = { history?: boolean };

/** Extra fills, extra strokes, inner shadow and gradient strokes of the selection (2026-12-03; lib/paintStack). */
export interface PaintStackSlice {
    /** Fills painted over the object's own, first one on top. `history: false` = a drag preview. */
    setExtraFills: (fills: PaintLayer[], opts?: ApplyOpts) => boolean;
    /** Strokes painted behind the object's own, first one on top. */
    setExtraStrokes: (strokes: StrokeLayer[], opts?: ApplyOpts) => boolean;
    /** null removes it. */
    setInnerShadow: (shadow: ShadowStyle | null, opts?: ApplyOpts) => boolean;
    /** Paints the selection's stroke with a gradient (a missing stroke gets the default width). */
    applyGradientStroke: (gradient: GradientFill, opts?: ApplyOpts) => boolean;
}

type Peers = {
    canvas?: Canvas | null;
    saveState?: () => void;
};

export const createPaintStackSlice: SliceCreator<PaintStackSlice> = (set, get) => {
    /** Runs `change` on the selection's painted parts (a group is painted through its parts): one undo step. */
    const paint = (
        kind: 'fill' | 'stroke',
        change: (o: FabricObject) => void,
        opts: ApplyOpts = {},
        fits: (o: FabricObject) => boolean = () => true,
    ): boolean => {
        const { canvas, saveState } = get() as unknown as Peers;
        const active = canvas?.getActiveObjects().filter((o) => !o.excludeFromExport) ?? [];
        const parts = paintTargets(active, kind);
        // an inner shadow also goes on pictures, which `paintTargets` leaves out for fills
        if (kind === 'fill') parts.push(...active.filter((o) => o.type?.toLowerCase() === 'image'));
        const targets = parts.filter(fits);
        if (!canvas || !targets.length) return false;
        try {
            for (const o of targets) {
                change(o);
                o.set('dirty', true);
                o.group?.set('dirty', true); // a cached parent group redraws its parts
            }
            canvas.requestRenderAll();
            if (opts.history !== false) saveState?.();
            return true;
        } catch (err) {
            console.error('[paintStack] could not paint the selection:', err);
            return false;
        }
    };

    const setStack = (o: FabricObject, patch: Partial<PaintStack>) =>
        o.set({
            paintStack: cleanStack({ ...(stackOf(o) ?? EMPTY_STACK), ...patch }),
        } as Partial<FabricObject>);

    return {
        setExtraFills: (fills, opts) =>
            paint(
                'fill',
                (o) => setStack(o, { fills: fills.slice(0, MAX_PAINTS) }),
                opts,
                (o) => stackSupport(o).fills,
            ),

        setExtraStrokes: (strokes, opts) =>
            paint(
                'stroke',
                (o) => setStack(o, { strokes: strokes.slice(0, MAX_PAINTS) }),
                opts,
                (o) => stackSupport(o).strokes,
            ),

        setInnerShadow: (inner, opts) =>
            paint(
                'fill',
                (o) => setStack(o, { inner }),
                opts,
                (o) => stackSupport(o).inner,
            ),

        applyGradientStroke: (gradient, opts) =>
            paint(
                'stroke',
                (o) => {
                    const { strokeWidth } = PAINT_DEFAULTS.shape;
                    if (!hasStroke(o)) {
                        o.set({ strokeWidth });
                        set({ strokeWidth }, false, 'paintStack/strokeWidth');
                    }
                    o.set({ stroke: toFabricGradient(gradient) });
                    o.setCoords();
                },
                opts,
            ),
    };
};
