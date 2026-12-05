import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import clsx from 'clsx';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import {
    celIdOf,
    celSpans,
    exposedIndex,
    isCelLayer,
    setCelLength,
    type Cel,
} from '@/lib/canvas/cels';
import type { DocLayer } from '@/lib/canvas/docLayers';
import { Button } from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import { LABEL_W, LANE_X } from './animation.logic';

type CelLayer = DocLayer & { cels: Cel[] };
/** Below this block width (px) the end handle does not take the pointer. */
const MIN_DRAG_W = 14;

/** Objects per drawing of the page (a drawing with none is blank); follows the object list. */
function useDrawingCounts() {
    const canvas = useStore((s) => s.canvas);
    const objects = useStore((s) => s.layers);
    return useMemo(() => {
        const n = new Map<string, number>();
        if (!objects) return n; // the object list changes whenever the canvas does
        for (const o of canvas?.getObjects() ?? []) {
            const id = celIdOf(o);
            if (id) n.set(id, (n.get(id) ?? 0) + 1);
        }
        return n;
    }, [canvas, objects]);
}

/** One drawing on the strip: click to show it; the handle at its end sets how long it holds. */
function CelBlock({
    layer,
    index,
    start,
    end,
    blank,
    pps,
    onLength,
}: {
    layer: CelLayer;
    index: number;
    start: number;
    end: number;
    blank: boolean;
    pps: number;
    onLength: (celId: string, frames: number, done: boolean) => void;
}) {
    const cel = layer.cels[index];
    const shown = useStore((s) => exposedIndex(layer.cels, s.currentTime) === index);
    const fps = useStore((s) => s.animFps);
    const drag = useRef<{ x: number; frames: number } | null>(null);
    const frame = 1000 / fps;
    const frames = Math.max(1, Math.round((end - start) / frame));
    const last = index === layer.cels.length - 1;
    const left = LANE_X + (start / 1000) * pps;
    const width = Math.max(6, ((end - start) / 1000) * pps);
    const name = `Drawing ${index + 1}${blank ? ' (blank)' : ''}`;

    const show = () => {
        const st = useStore.getState();
        st.setActiveLayer(layer.id);
        st.pause();
        st.seek(start);
    };
    const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            show();
        }
    };
    const handleKey = (e: KeyboardEvent) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        onLength(cel.id, frames + d, true);
    };
    const onDown = (e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, frames };
    };
    const framesAt = (e: PointerEvent) =>
        Math.max(1, drag.current!.frames + Math.round(((e.clientX - drag.current!.x) / pps) * fps));
    const onMove = (e: PointerEvent) => {
        if (drag.current) onLength(cel.id, framesAt(e), false);
    };
    const onUp = (e: PointerEvent) => {
        if (drag.current) onLength(cel.id, framesAt(e), true);
        drag.current = null;
    };

    return (
        <>
            <div
                role="button"
                tabIndex={0}
                aria-label={`${name}, ${(start / 1000).toFixed(2)} s, ${last ? 'to the end' : `${frames} frames`}`}
                aria-pressed={shown}
                title={`${name}: click to show it`}
                data-cel={cel.id}
                className={clsx(
                    'absolute top-1 flex h-6 items-center overflow-hidden rounded-sm border px-1 text-[10px] font-medium',
                    shown
                        ? 'border-primary-500 bg-primary-500/25 text-ink'
                        : 'border-line bg-surface-strong text-ink-muted',
                    blank && 'border-dashed bg-transparent',
                )}
                style={{ left, width }}
                onClick={show}
                onKeyDown={onKey}
            >
                {index + 1}
            </div>
            {!last && (
                <div
                    role="slider"
                    tabIndex={0}
                    aria-label={`Length of drawing ${index + 1}`}
                    aria-valuemin={1}
                    aria-valuenow={frames}
                    aria-valuetext={`${frames} frames`}
                    title="Drag to hold this drawing longer or shorter (the drawings after it move)"
                    className={clsx(
                        'absolute top-1 z-10 h-6 w-1 cursor-ew-resize touch-none rounded-sm hover:bg-primary-500/60 focus-visible:bg-primary-500',
                        // a short drawing stays clickable: zoom in to drag (the arrow keys always work)
                        width < MIN_DRAG_W && 'pointer-events-none',
                    )}
                    style={{ left: left + width - 2 }}
                    onPointerDown={onDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={onUp}
                    onKeyDown={handleKey}
                />
            )}
        </>
    );
}

/** One frame-by-frame layer: its name and New drawing on the left, its drawings on the lane. */
function CelRow({
    layer,
    pps,
    counts,
}: {
    layer: CelLayer;
    pps: number;
    counts: Map<string, number>;
}) {
    const s = useStore(
        useShallow((st) => ({
            duration: st.animDuration,
            fps: st.animFps,
            active: st.activeLayerId === layer.id,
            setActiveLayer: st.setActiveLayer,
            addCel: st.addCel,
            setLength: st.setCelLength,
        })),
    );
    const [preview, setPreview] = useState<{ id: string; frames: number } | null>(null);
    const cels = preview
        ? setCelLength(layer.cels, preview.id, preview.frames * (1000 / s.fps), 1000 / s.fps)
        : layer.cels;
    const shownLayer = { ...layer, cels };
    const onLength = (id: string, frames: number, done: boolean) => {
        if (!done) return setPreview({ id, frames });
        setPreview(null);
        s.setLength(layer.id, id, frames);
    };

    return (
        <div className="relative flex h-8 border-b an-bd-soft" data-cel-layer={layer.id}>
            <div
                className={clsx(
                    'sticky left-0 z-30 flex shrink-0 items-center gap-0.5 bg-surface px-1',
                    s.active && 'shadow-[inset_2px_0_0_var(--color-primary-500)]',
                )}
                style={{ width: LABEL_W }}
            >
                <Icon name="onion-skin" className="shrink-0 text-ink-muted" />
                <Button
                    variant="ghost"
                    size="sm"
                    className="min-w-0 flex-1 justify-start truncate"
                    title="Draw on this layer"
                    onClick={() => s.setActiveLayer(layer.id)}
                >
                    {layer.name}
                </Button>
                <IconButton
                    size="sm"
                    aria-label={`New drawing on ${layer.name}`}
                    title="New blank drawing at the playhead"
                    icon={<Icon name="plus" />}
                    onClick={() => void s.addCel('blank', layer.id)}
                />
            </div>
            {celSpans(cels, Math.max(s.duration, cels.at(-1)?.time ?? 0)).map((span, i) => (
                <CelBlock
                    key={span.cel.id}
                    layer={shownLayer}
                    index={i}
                    start={span.start}
                    end={span.end}
                    blank={!counts.get(span.cel.id)}
                    pps={pps}
                    onLength={onLength}
                />
            ))}
        </div>
    );
}

/**
 * The exposure strip (ROADMAP F4 item 9c): one row per frame-by-frame layer of the page, above the keyframe
 * rows. Each drawing is a block from its start to the next drawing; drag a block's end to hold it longer.
 */
export function CelLanes({ pps }: { pps: number }) {
    const layers = useStore((s) => s.pageLayers);
    const celLayers = useMemo(() => layers.filter(isCelLayer).reverse(), [layers]);
    const counts = useDrawingCounts();
    if (!celLayers.length) return null;
    return (
        <div role="group" aria-label="Drawings">
            {celLayers.map((l) => (
                <CelRow key={l.id} layer={l} pps={pps} counts={counts} />
            ))}
        </div>
    );
}

export default CelLanes;
