import {
    useEffect,
    useReducer,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent,
} from 'react';
import type { FabricObject } from 'fabric';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { getAnimId, labelOf } from '@/animation/engine';
import { apply, boneIndex, inv, rigOf } from '@/animation/rig/rigModel';

interface Props {
    /** the page in stage coordinates (CSS px), as `PageOverlays` gives it */
    left: number;
    top: number;
    /** CSS px per page (scene) px */
    scale: number;
}

const BONE_COLOR = '#0ea5e9';
const jointOf = (o: FabricObject) => apply(o.calcTransformMatrix(), rigOf(o)?.pivot ?? [0, 0]);

/**
 * The skeleton of the page's cut-out rigs on the board (ROADMAP F4 item 9d): a line from each bone's parent joint
 * to its own, a dot on every joint, and a ring on the selected bone's joint to drag (or nudge with the arrow
 * keys) where it turns. Shown with the timeline open, Show bones on, not playing. DOM over the page, never
 * exported.
 */
export function RigOverlay(p: Props) {
    const on = useStore((s) => s.timelineOpen && s.showBones && !s.isPlaying);
    return on ? <Skeleton {...p} /> : null;
}

function Skeleton({ left, top, scale }: Props) {
    const s = useStore(
        useShallow((st) => ({
            canvas: st.canvas,
            time: st.currentTime,
            tracks: st.tracks,
            version: st.rigVersion,
            setPivot: st.setBonePivot,
        })),
    );
    // the board moves bones without the store knowing: redraw with it
    const [, redraw] = useReducer((n: number) => n + 1, 0);
    useEffect(() => {
        const c = s.canvas;
        if (!c) return;
        const offs = (
            [
                'object:moving',
                'object:rotating',
                'object:scaling',
                'object:modified',
                'selection:created',
                'selection:updated',
                'selection:cleared',
            ] as const
        ).map((ev) => c.on(ev, redraw));
        return () => offs.forEach((off) => off());
    }, [s.canvas]);
    const svg = useRef<SVGSVGElement>(null);
    const [drag, setDrag] = useState<[number, number] | null>(null);

    const objs = s.canvas?.getObjects() ?? [];
    if (!objs.some((o) => rigOf(o)?.parent)) return null;
    const idx = boneIndex(objs);
    const active = s.canvas?.getActiveObject();
    const activeId = active ? getAnimId(active) : undefined;
    const isBone = !!active && (!!rigOf(active) || (!!activeId && idx.children.has(activeId)));
    const selected = isBone && objs.includes(active!) ? active : undefined;
    const at = ([x, y]: [number, number]) => [left + x * scale, top + y * scale] as const;

    const scenePoint = (e: PointerEvent): [number, number] | null => {
        const r = svg.current?.getBoundingClientRect();
        return r ? [(e.clientX - r.left - left) / scale, (e.clientY - r.top - top) / scale] : null;
    };
    const toLocal = (o: FabricObject, pt: [number, number]) => {
        const [x, y] = apply(inv(o.calcTransformMatrix()), pt);
        return [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as [number, number];
    };
    const nudge = (e: KeyboardEvent) => {
        const step = e.shiftKey ? 10 : 1;
        const d = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
        }[e.key];
        if (!d || !selected) return;
        e.preventDefault();
        const [px, py] = rigOf(selected)?.pivot ?? [0, 0];
        s.setPivot([px + d[0], py + d[1]]);
    };

    return (
        <svg
            ref={svg}
            className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
            aria-label="Bones"
            role="group"
        >
            {idx.order.map((id) => {
                const o = idx.byId.get(id)!;
                const parent = idx.byId.get(rigOf(o)!.parent!)!;
                const [x0, y0] = at(jointOf(parent));
                const [x1, y1] = at(jointOf(o));
                return (
                    <g key={id} stroke={BONE_COLOR} fill="white">
                        <line
                            x1={x0}
                            y1={y0}
                            x2={x1}
                            y2={y1}
                            strokeWidth={2}
                            strokeLinecap="round"
                        />
                        <circle cx={x0} cy={y0} r={3} strokeWidth={1.5} />
                        <circle cx={x1} cy={y1} r={3} strokeWidth={1.5} />
                    </g>
                );
            })}
            {selected &&
                (() => {
                    const [cx, cy] = at(drag ?? jointOf(selected));
                    return (
                        <circle
                            role="button"
                            tabIndex={0}
                            aria-label={`Joint of ${labelOf(selected)}: drag or use the arrow keys to move it`}
                            cx={cx}
                            cy={cy}
                            r={7}
                            fill="none"
                            stroke={BONE_COLOR}
                            strokeWidth={2.5}
                            className="pointer-events-auto cursor-move touch-none"
                            onKeyDown={nudge}
                            onPointerDown={(e) => {
                                e.stopPropagation();
                                e.currentTarget.setPointerCapture?.(e.pointerId);
                                setDrag(jointOf(selected));
                            }}
                            onPointerMove={(e) => {
                                const pt = drag && scenePoint(e);
                                if (pt) setDrag(pt);
                            }}
                            onPointerUp={() => {
                                if (drag) s.setPivot(toLocal(selected, drag));
                                setDrag(null);
                            }}
                            onPointerCancel={() => setDrag(null)}
                        />
                    );
                })()}
        </svg>
    );
}

export default RigOverlay;
