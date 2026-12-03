import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import type { GuideAxis } from '@/lib/document/rulerGuides';

/** Illustrator's guide cyan: told apart from the magenta margins, the red snap lines and the brand selection. */
const COLOR = '#06b6d4';

/**
 * Ruler guides over the design page (2026-12-03): drag one out of a ruler, drag it to move it, drop it back on the ruler
 * to remove it (Pages › Page setup lists them, for the keyboard). DOM, so never exported. In the stage's coordinates:
 * `left` / `top` = the page, `scale` = CSS px per page px.
 */
export function RulerGuides({ left, top, scale }: { left: number; top: number; scale: number }) {
    const layer = useRef<HTMLDivElement>(null);
    const { guides, drag, shown, canDrag, startDrag, moveDrag, endDrag } = useStore(
        useShallow((s) => ({
            guides: s.rulerGuides,
            drag: s.rulerGuideDrag,
            shown: s.pageSetup.guides,
            canDrag: s.activeTool === 'select',
            startDrag: s.startRulerGuideDrag,
            moveDrag: s.moveRulerGuideDrag,
            endDrag: s.endRulerGuideDrag,
        })),
    );
    const dragging = !!drag;
    const axis = drag?.axis;

    useEffect(() => {
        const el = layer.current;
        if (!dragging || !el || !axis) return;
        const onMove = (e: PointerEvent) => {
            const stage = el.getBoundingClientRect();
            const view = el.closest('[data-board-scroll]')?.getBoundingClientRect() ?? stage;
            const outside = axis === 'x' ? e.clientX < view.left : e.clientY < view.top;
            const at =
                axis === 'x'
                    ? (e.clientX - stage.left - left) / scale
                    : (e.clientY - stage.top - top) / scale;
            moveDrag(outside ? null : Math.round(at));
        };
        const onUp = () => endDrag();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') endDrag(false);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
            window.removeEventListener('keydown', onKey);
        };
    }, [dragging, axis, left, top, scale, moveDrag, endDrag]);

    if (scale <= 0) return null;
    const line = (lineAxis: GuideAxis, pos: number, index: number | null) => {
        const vertical = lineAxis === 'x';
        const at = (vertical ? left : top) + pos * scale;
        const live = index === null || (drag?.axis === lineAxis && drag.index === index);
        return (
            <div
                key={`${lineAxis}${index}`}
                data-ruler-guide={lineAxis}
                title={`${vertical ? 'X' : 'Y'} ${pos} px`}
                onPointerDown={(e: ReactPointerEvent) => {
                    if (e.button || index === null) return;
                    e.preventDefault();
                    e.stopPropagation(); // the click belongs to the guide, not to the board under it
                    startDrag(lineAxis, index);
                }}
                className={`absolute ${vertical ? 'inset-y-0 w-[7px] cursor-col-resize' : 'inset-x-0 h-[7px] cursor-row-resize'} ${
                    canDrag && !dragging ? 'pointer-events-auto' : ''
                }`}
                style={vertical ? { left: at - 3 } : { top: at - 3 }}
            >
                <div
                    className={`absolute ${vertical ? 'inset-y-0 left-[3px] w-px' : 'inset-x-0 top-[3px] h-px'}`}
                    style={{ backgroundColor: COLOR, opacity: live ? 1 : 0.7 }}
                />
            </div>
        );
    };
    const moved = (lineAxis: GuideAxis, index: number) =>
        drag?.axis === lineAxis && drag.index === index;
    return (
        <div
            ref={layer}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
        >
            {shown &&
                (['x', 'y'] as const).flatMap((a) =>
                    guides[a].map((pos, i) =>
                        moved(a, i) ? drag!.to !== null && line(a, drag!.to, i) : line(a, pos, i),
                    ),
                )}
            {drag && drag.index === null && drag.to !== null && line(drag.axis, drag.to, null)}
        </div>
    );
}
