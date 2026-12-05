import { useMemo, useRef, type PointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { getAnimId, type Keyframe, type PathHandles, type Vec2 } from '@/animation/engine';
import { centresAt, PATH_COLOR } from '@/animation/overlay/motionPath';
import { positionKeys } from '@/animation/spatial';
import { useCanvasSelection } from './useAnimationCanvas';

interface Props {
    /** the page in stage coordinates (CSS px), as `PageOverlays` gives it */
    left: number;
    top: number;
    /** CSS px per page (scene) px */
    scale: number;
}

const len = (v: Vec2) => Math.hypot(v[0], v[1]);

/**
 * The bezier handles of a curved motion path, on the board (ROADMAP F4 item 9b). Shown while the timeline is open
 * with Motion path on, not playing, for one selected object whose path has handles (Pose › Motion path › Smooth
 * makes them). Drag a handle to bend the path; the other handle of the key turns with it (Alt: only this one).
 * DOM over the page like the ruler guides, so it is never exported.
 */
export function MotionPathHandles(p: Props) {
    const on = useStore((s) => s.timelineOpen && s.motionPath && !s.isPlaying);
    return on ? <Handles {...p} /> : null;
}

function Handles({ left, top, scale }: Props) {
    const { canvas, tracks, setHandles } = useStore(
        useShallow((s) => ({
            canvas: s.canvas,
            tracks: s.tracks,
            setHandles: s.setKeyPathHandles,
        })),
    );
    const selection = useCanvasSelection();
    const svg = useRef<SVGSVGElement>(null);
    const drag = useRef<{ key: Keyframe; which: 'in' | 'out'; centre: Vec2 } | null>(null);

    const id = selection.count === 1 ? selection.ids[0] : undefined;
    const track = id ? tracks[id] : undefined;
    const obj = id ? canvas?.getObjects().find((o) => getAnimId(o) === id) : undefined;
    const keys = useMemo(() => (track ? positionKeys(track) : []), [track]);
    const centres = useMemo(
        () =>
            obj && track && keys.length > 1
                ? centresAt(
                      obj,
                      track,
                      keys.map((k) => k.time),
                  )
                : [],
        [obj, track, keys],
    );
    if (!track || !id || !centres.length || !keys.some((k) => k.path)) return null;

    const at = (v: Vec2) => [left + v[0] * scale, top + v[1] * scale] as const;
    const onMove = (e: PointerEvent) => {
        const d = drag.current;
        const r = svg.current?.getBoundingClientRect();
        if (!d || !r) return;
        const h: Vec2 = [
            (e.clientX - r.left - left) / scale - d.centre[0],
            (e.clientY - r.top - top) / scale - d.centre[1],
        ];
        const other = d.which === 'out' ? 'in' : 'out';
        const next: PathHandles = { ...d.key.path, [d.which]: h };
        const o = d.key.path?.[other];
        if (o && !e.altKey && len(h) > 0) {
            const k = -len(o) / len(h); // the other handle stays on the same line, keeping its length
            next[other] = [h[0] * k, h[1] * k];
        }
        setHandles(id, d.key.id, next, `path:${d.key.id}`);
    };

    return (
        <svg
            ref={svg}
            className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
            aria-label="Motion path handles"
            role="group"
        >
            {keys.map((k, i) =>
                (['in', 'out'] as const).map((which) => {
                    const h = k.path?.[which];
                    if (!h) return null;
                    const c = centres[i];
                    const [x0, y0] = at(c);
                    const [x1, y1] = at([c[0] + h[0], c[1] + h[1]]);
                    return (
                        <g key={`${k.id}-${which}`}>
                            <line
                                x1={x0}
                                y1={y0}
                                x2={x1}
                                y2={y1}
                                stroke={PATH_COLOR}
                                strokeWidth={1.5}
                            />
                            <circle
                                role="button"
                                aria-label={`Path handle ${which === 'in' ? 'into' : 'out of'} key ${i + 1}`}
                                cx={x1}
                                cy={y1}
                                r={5}
                                fill="white"
                                stroke={PATH_COLOR}
                                strokeWidth={2}
                                className="pointer-events-auto cursor-grab touch-none"
                                onPointerDown={(e) => {
                                    e.stopPropagation();
                                    e.currentTarget.setPointerCapture?.(e.pointerId);
                                    drag.current = { key: k, which, centre: c };
                                }}
                                onPointerMove={onMove}
                                onPointerUp={() => (drag.current = null)}
                                onPointerCancel={() => (drag.current = null)}
                            />
                        </g>
                    );
                }),
            )}
        </svg>
    );
}

export default MotionPathHandles;
