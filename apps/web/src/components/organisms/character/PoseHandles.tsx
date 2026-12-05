import clsx from 'clsx';
import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import type { LimbEnd } from '@/character/rig/limbDrag';
import { poseHandles, stageToWorld, type EndHandle } from '@/character/render/poseHandles';
import type { RenderModel } from '@/character/render/renderCharacter';
import { END_LABELS } from './StudioJointEditor';

/** cm a handle moves per arrow key (Shift: × 5) */
const KEY_STEP = 2;

/**
 * Drag handles on the hands and feet (pro animation phase 5), over the studio's figure while the Poses tab is open.
 * Same viewBox as `CharacterView`, so a handle sits on the drawn hand or foot; the rest of the overlay lets clicks
 * through to the parts. A drag keeps the end at its depth from the camera; the arrow keys move it too. A pinned end
 * is drawn filled; the focused one gets a thicker, darker ring.
 */
export function PoseHandles({ model }: { model: RenderModel }) {
    const s = useStore(
        useShallow((st) => ({
            character: st.studioCharacter,
            camera: st.studioCamera,
            pins: st.studioPins,
            drag: st.dragStudioEnd,
        })),
    );
    const view = useMemo(
        () => (s.character ? poseHandles(s.character, s.camera) : null),
        [s.character, s.camera],
    );
    const svg = useRef<SVGSVGElement>(null);
    const held = useRef<{ end: LimbEnd; depth: number } | null>(null);
    if (!view) return null;
    const [x, y, w, h] = model.viewBox;
    const r = model.height * 0.02;

    const moveTo = (end: LimbEnd, sx: number, sy: number, depth: number) =>
        s.drag(end, stageToWorld(s.camera, view, sx, sy, depth));
    const onMove = (e: PointerEvent<SVGCircleElement>) => {
        const ctm = svg.current?.getScreenCTM();
        if (!held.current || !ctm) return;
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
        moveTo(held.current.end, p.x, p.y, held.current.depth);
    };
    const onKey = (e: KeyboardEvent<SVGCircleElement>, hd: EndHandle) => {
        const d = e.shiftKey ? KEY_STEP * 5 : KEY_STEP;
        const by: Record<string, [number, number]> = {
            ArrowLeft: [-d, 0],
            ArrowRight: [d, 0],
            ArrowUp: [0, -d],
            ArrowDown: [0, d],
        };
        const step = by[e.key];
        if (!step) return;
        e.preventDefault();
        moveTo(hd.end, hd.x + step[0], hd.y + step[1], hd.depth);
    };
    return (
        <svg
            ref={svg}
            viewBox={`${x} ${y} ${w} ${h}`}
            preserveAspectRatio="xMidYMid meet"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-label="Hand and foot handles"
            role="group"
        >
            {view.handles.map((hd) => (
                <circle
                    key={hd.end}
                    cx={hd.x}
                    cy={hd.y}
                    r={r}
                    role="button"
                    tabIndex={0}
                    aria-label={`Move the ${END_LABELS[hd.end]}: drag, or use the arrow keys`}
                    data-end={hd.end}
                    className={clsx(
                        'pointer-events-auto cursor-grab stroke-primary-600 outline-none focus-visible:stroke-primary-800 focus-visible:[stroke-width:2] active:cursor-grabbing',
                        s.pins[hd.end] ? 'fill-primary-500' : 'fill-primary-500/25',
                    )}
                    strokeWidth={r * 0.25}
                    onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        held.current = { end: hd.end, depth: hd.depth };
                    }}
                    onPointerMove={onMove}
                    onPointerUp={() => (held.current = null)}
                    onPointerCancel={() => (held.current = null)}
                    onKeyDown={(e) => onKey(e, hd)}
                />
            ))}
        </svg>
    );
}

export default PoseHandles;
