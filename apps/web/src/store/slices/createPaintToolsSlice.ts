/**
 * Paint tools: Paint bucket (G), Spray (Shift + B; its Copy mode is ./paintTools/copySpray*), Lasso (L),
 * Geometry (D: Drafter, Scale, Set square, Protractor, Compass), "Reflect selection" and the Brush
 * settings overrides of the stamp brushes. Settings live here; the tools listen on the canvas only while
 * active (attached / detached by the store subscription below, like the Pen and the Laser). The geometry is in
 * lib/canvas (floodFill, traceContours, lasso, drafter, geometry, symmetry); the canvas work in ./paintTools.
 *
 * Every document change is a normal canvas add / set: history records it from `object:added` (one step per
 * action; `saveState()` where no event fires). Drawing guides (the symmetry axes) are helper objects:
 * excluded from export, layers, snapping and history.
 */
import * as fabric from 'fabric';
import type { SliceCreator } from '../types';
import { screenScale } from '@/lib/canvas/screenScale';
import type { SymmetryMode } from '@/lib/canvas/symmetry';
import type { VariationSettings } from '@/lib/canvas/symmetryVariation';
import { objectBox, symmetryPlanOf, type SymmetryStateView } from './symmetry/symmetrySetup';
import { resolveStamp, type StampParams } from '@/lib/brushes/stamp/stampParams';
import { loadToolPrefs, watchToolPrefs } from './paintTools/toolPrefs';
import type { Pt } from '@/lib/canvas/lasso';
import type { Unit } from '@/lib/units';
import { sanitizeSprayStyle, sprayToolFor, type SprayStyle } from '../sprayStyle';
import { copiesForPlan, type CopyPlan } from '../brushes/symmetryCopies';
import { linkCopies } from './symmetry/symmetryLinks';
import { bucketFill, isHelperObject, type BucketResult } from './paintTools/bucketFill';
import { attachLasso, lassoTargets, selectObjects } from './paintTools/lassoTool';
import { attachGeometry } from './paintTools/geometryTool';
import { geometryObject } from './paintTools/geometryObjects';
import { createCopySpray, type CopySprayActions } from './paintTools/copySprayActions';
import {
    sanitizeBucketStyle,
    sanitizeGeometryStyle,
    sanitizeLassoStyle,
    type BucketStyle,
    type GeometryStyle,
    type LassoStyle,
} from './paintTools/paintToolStyles';

export type ReflectOptions = {
    /** Default: the drawing symmetry's mode (left-right when it is off). */
    mode?: Exclude<SymmetryMode, 'none'>;
    /** Mirror axis angle (degrees) for 'angle' / 'kaleido'. */
    angle?: number;
    /** Copies around the centre for 'radial' / 'kaleido'. */
    count?: number;
    /** Centre: the selection's centre, the middle of the page / view, or the symmetry source. */
    around?: 'selection' | 'page' | 'source';
};

export interface PaintToolsSlice extends CopySprayActions {
    bucketStyle: BucketStyle;
    setBucketStyle: (patch: Partial<BucketStyle>) => void;
    lassoStyle: LassoStyle;
    setLassoStyle: (patch: Partial<LassoStyle>) => void;
    geometryStyle: GeometryStyle;
    setGeometryStyle: (patch: Partial<GeometryStyle>) => void;
    sprayStyle: SprayStyle;
    setSprayStyle: (patch: Partial<SprayStyle>) => void;
    /** Brush settings panel: per stamp brush, the settings changed from the library's. */
    stampOverrides: Record<string, Partial<StampParams>>;
    setStampOverride: (brushId: string, patch: Partial<StampParams>) => void;
    resetStampOverride: (brushId: string) => void;
    /** Paint bucket at a scene point with the drawing colour. */
    bucketFillAt: (point: Pt) => BucketResult['kind'];
    /** Lasso: select what a loop (scene points) picks. Returns how many objects are selected. */
    lassoSelect: (loop: Pt[], mode?: 'replace' | 'add' | 'subtract') => number;
    /** Lasso fill: the loop becomes a filled shape in the drawing colour. */
    lassoFill: (loop: Pt[]) => boolean;
    /** Geometry tool: add what the instrument makes from its points (scene); see geometryObject. */
    geometryDraw: (points: Pt[], sweep?: number) => boolean;
    /** Symmetry copies of the selection (one undo step). Returns how many copies were added. */
    reflectSelection: (options?: ReflectOptions) => Promise<number>;
}

export const createPaintToolsSlice: SliceCreator<PaintToolsSlice> = (set, get, store) => {
    type Peers = PaintToolsSlice & {
        canvas?: fabric.Canvas | null;
        activeTool?: string;
        setActiveTool?: (tool: string) => void;
        color?: string;
        unit?: Unit;
        boardMode?: 'design' | 'whiteboard' | null;
        saveState?: (immediate?: boolean) => void;
        showToast?: (o: { message: string }) => void;
        isPageSwitching?: boolean;
        _isRestoring?: boolean;
        currentPageId?: string | null;
        zoom?: number;
        symmetry?: SymmetryMode;
        symmetryCenter?: Pt | null;
        symmetryAngle?: number;
        symmetryCount?: number;
    };
    const peers = () => get() as unknown as Peers;
    const saved = loadToolPrefs(); // BUG-222: tool settings survive a reload
    watchToolPrefs(store as Parameters<typeof watchToolPrefs>[0]);
    const screen = () => {
        const c = peers().canvas;
        return c ? screenScale(c) : 1;
    };
    const toast = (message: string) => peers().showToast?.({ message });
    const copySpray = createCopySpray(set as never, get);

    /* -------------------- tool listeners (while the tool is active) -------------------- */

    let detach: (() => void) | null = null;
    const attach = (tool: string | undefined, canvas: fabric.Canvas) => {
        if (tool === 'bucket') {
            const onDown = (opt: { e?: { button?: number }; scenePoint?: Pt }) => {
                if (opt?.e?.button || !opt?.scenePoint) return;
                get().bucketFillAt({ x: opt.scenePoint.x, y: opt.scenePoint.y });
            };
            const off = canvas.on('mouse:down', onDown as never);
            detach = () => off();
        } else if (tool === 'lasso')
            detach = attachLasso(canvas, {
                style: () => get().lassoStyle,
                onSelect: (loop, mode) => get().lassoSelect(loop, mode),
                onFill: (loop) => get().lassoFill(loop),
                onEscape: () => peers().setActiveTool?.('select'),
                screen,
            });
        else if (tool === 'geometry')
            detach = attachGeometry(canvas, {
                style: () => get().geometryStyle,
                color: () => peers().color ?? '#000000',
                unit: () => peers().unit ?? 'px',
                screen,
                onDraw: (points, sweep) => get().geometryDraw(points, sweep),
                onEscape: () => peers().setActiveTool?.('select'),
            });
        else if (tool === 'copySpray') detach = copySpray.attach(canvas, screen);
    };

    store?.subscribe?.((state, prevState) => {
        const next = state as unknown as Peers;
        const prev = prevState as unknown as Peers;
        if (next.activeTool !== prev.activeTool || next.canvas !== prev.canvas) {
            detach?.();
            detach = null;
            if (next.canvas) attach(next.activeTool, next.canvas);
        }
    });

    const addAndRecord = (canvas: fabric.Canvas, obj: fabric.FabricObject) => {
        canvas.add(obj);
        canvas.requestRenderAll();
        peers().saveState?.(true); // one click, one undo step, however fast the next (BUG-223)
    };

    return {
        ...copySpray.state,
        bucketStyle: saved.bucketStyle,
        setBucketStyle: (patch) =>
            set(
                { bucketStyle: sanitizeBucketStyle(get().bucketStyle, patch) },
                false,
                'paint/bucket',
            ),
        lassoStyle: saved.lassoStyle,
        setLassoStyle: (patch) =>
            set({ lassoStyle: sanitizeLassoStyle(get().lassoStyle, patch) }, false, 'paint/lasso'),
        geometryStyle: saved.geometryStyle,
        setGeometryStyle: (patch) =>
            set(
                { geometryStyle: sanitizeGeometryStyle(get().geometryStyle, patch) },
                false,
                'paint/geometry',
            ),
        sprayStyle: saved.sprayStyle,
        setSprayStyle: (patch) => {
            const prevMode = get().sprayStyle.mode;
            set({ sprayStyle: sanitizeSprayStyle(get().sprayStyle, patch) }, false, 'paint/spray');
            const s = get() as unknown as Peers & { updateBrush?: (p: object) => void };
            const open = s.activeTool === 'spray' || s.activeTool === 'copySpray';
            // to or from Copy swaps the tool underneath (Copy snapshots the selection now)
            if (open && sprayToolFor(s.sprayStyle.mode) !== sprayToolFor(prevMode))
                s.setActiveTool?.('spray');
            else if (s.activeTool === 'spray') s.updateBrush?.({}); // the open Spray draws with it now
        },

        stampOverrides: saved.stampOverrides,
        setStampOverride: (brushId, patch) => {
            const prev = get().stampOverrides[brushId] ?? {};
            const merged = { ...prev, ...patch };
            // keep only valid values (resolveStamp drops junk); store the partial, not the full set
            const valid = resolveStamp(merged);
            const clean = Object.fromEntries(
                Object.keys(merged).map((k) => [k, valid[k as keyof StampParams]]),
            ) as Partial<StampParams>;
            set(
                { stampOverrides: { ...get().stampOverrides, [brushId]: clean } },
                false,
                'paint/stamp',
            );
            const s = get() as unknown as { brush?: string; updateBrush?: (p: object) => void };
            if (s.brush === brushId) s.updateBrush?.({});
        },
        resetStampOverride: (brushId) => {
            const rest = { ...get().stampOverrides };
            delete rest[brushId];
            set({ stampOverrides: rest }, false, 'paint/stamp-reset');
            const s = get() as unknown as { brush?: string; updateBrush?: (p: object) => void };
            if (s.brush === brushId) s.updateBrush?.({});
        },

        bucketFillAt: (point) => {
            const s = peers();
            const canvas = s.canvas;
            if (!canvas) return 'none';
            try {
                const result = bucketFill(canvas, point, s.color ?? '#000000', get().bucketStyle, {
                    screen: screen(),
                    whiteboard: s.boardMode === 'whiteboard',
                });
                // a fill is its own undo step; a set() on a shape also fires no canvas event
                if (result.kind === 'shape' || result.kind === 'region') s.saveState?.(true);
                if (result.kind === 'open')
                    toast(
                        'That area is open to the edge of the view. Close the gap or raise "Gap".',
                    );
                canvas.requestRenderAll();
                return result.kind;
            } catch (err) {
                console.error('[paintTools] bucket fill failed', err);
                return 'none';
            }
        },

        lassoSelect: (loop, mode = 'replace') => {
            const s = peers();
            const canvas = s.canvas;
            if (!canvas || loop.length < 3) return 0;
            const picked = lassoTargets(canvas, loop, get().lassoStyle.match);
            const current = canvas.getActiveObjects();
            const result =
                mode === 'add'
                    ? [...current, ...picked.filter((o) => !current.includes(o))]
                    : mode === 'subtract'
                      ? current.filter((o) => !picked.includes(o))
                      : picked;
            s.setActiveTool?.('select'); // move the selection right away
            selectObjects(canvas, result);
            return result.length;
        },

        lassoFill: (loop) => {
            const s = peers();
            const canvas = s.canvas;
            if (!canvas || loop.length < 3) return false;
            const d = `M ${loop.map((p) => `${+p.x.toFixed(2)} ${+p.y.toFixed(2)}`).join(' L ')} Z`;
            const shape = new fabric.Path(d, {
                originX: 'left',
                originY: 'top',
                fill: s.color ?? '#000000',
                stroke: null,
                strokeWidth: 0,
            });
            (shape as unknown as Record<string, unknown>).name = 'Lasso fill';
            addAndRecord(canvas, shape);
            return true;
        },

        geometryDraw: (points, sweep = 0) => {
            const { canvas, color = '#000000', unit = 'px' } = peers();
            const [a, b] = points;
            if (!canvas || !a || !b || (a.x === b.x && a.y === b.y)) return false;
            try {
                const style = get().geometryStyle;
                addAndRecord(canvas, geometryObject(points, sweep, style, color, unit));
                return true;
            } catch (err) {
                console.error('[paintTools] geometry draw failed', err);
                return false;
            }
        },

        reflectSelection: async (options = {}) => {
            const canvas = peers().canvas;
            if (!canvas) return 0;
            const pageId = peers().currentPageId;
            const active = canvas.getActiveObject();
            const objects = canvas
                .getActiveObjects()
                .filter((o) => !isHelperObject(o as fabric.FabricObject & Record<string, unknown>));
            if (!active || !objects.length) return 0;
            try {
                // the whole symmetry setup (newer modes, chain, variation), around the chosen centre
                const s = get() as unknown as SymmetryStateView & { symmetryCopyPlan?: unknown };
                const around = options.around ?? 'selection';
                const current = s.symmetry && s.symmetry !== 'none' ? s.symmetry : 'x';
                const view: SymmetryStateView = {
                    ...s,
                    symmetryAngle: options.angle ?? s.symmetryAngle ?? 90,
                    symmetryCount: options.count ?? s.symmetryCount ?? 6,
                    ...(around === 'source'
                        ? {}
                        : around === 'page'
                          ? { symmetrySource: 'page', symmetryEdge: 'center' }
                          : {
                                symmetrySource: 'selection',
                                symmetryEdge: 'center',
                                symmetryBox: objectBox(active),
                            }),
                };
                const mode = options.mode ?? current;
                const plan = symmetryPlanOf(view, mode);
                const copyOptions = {
                    textMode: s.symmetryOptions?.textMode,
                    variation: (s as { symmetryVariation?: VariationSettings }).symmetryVariation,
                };
                // members of an ActiveSelection are placed relative to it: put them back on the canvas first
                canvas.discardActiveObject();
                const matrices = plan?.matrices ?? [];
                const linked = !!s.symmetryOptions?.linked && !!plan && mode !== 'curve';
                const copyPlan: CopyPlan =
                    mode === 'curve'
                        ? {
                              matrices: [],
                              options: copyOptions,
                              warp: (s.symmetryCopyPlan as (() => CopyPlan | null) | undefined)?.()
                                  ?.warp,
                          }
                        : {
                              matrices,
                              options: copyOptions,
                              onCopies: linked
                                  ? (src, made) =>
                                        linkCopies(
                                            src,
                                            made,
                                            matrices,
                                            copyOptions,
                                            plan!.frame.center,
                                        )
                                  : undefined,
                          };
                const copies = (
                    await Promise.all(objects.map((o) => copiesForPlan(o, copyPlan)))
                ).flat();
                // the page may have changed while clones (images) loaded: never add to another page
                const { canvas: now, isPageSwitching, currentPageId } = peers();
                if (now !== canvas || isPageSwitching || currentPageId !== pageId) return 0;
                if (!copies.length) return 0;
                const before = canvas.renderOnAddRemove;
                canvas.renderOnAddRemove = false;
                try {
                    canvas.add(...copies);
                } finally {
                    canvas.renderOnAddRemove = before;
                }
                selectObjects(canvas, [...objects, ...copies]);
                return copies.length;
            } catch (err) {
                console.error('[paintTools] reflect failed', err);
                return 0;
            }
        },
    };
};
