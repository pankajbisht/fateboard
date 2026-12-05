import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import {
    NUM_PROPS,
    usedProps,
    type Bezier,
    type Keyframe,
    type NumProp,
    type Track,
} from '@/animation/engine';
import { useUnit } from '@hooks/useUnit';
import { PROP_LABELS, propField } from './animation.labels';
import { timecode } from './animation.logic';
import { GraphToolbar } from './GraphToolbar';
import {
    bezierFromHandle,
    curvePoints,
    fromX,
    fromY,
    graphBox,
    handlePoints,
    propKeys,
    segmentBezier,
    toX,
    toY,
    type GraphBox,
} from './graph.logic';

type Drag =
    | { kind: 'key'; key: Keyframe; box: GraphBox }
    | { kind: 'out' | 'in'; a: Keyframe; b: Keyframe; bz: Bezier; box: GraphBox };

/** Size of an element (0 × 0 without layout, e.g. in tests: a fixed fallback is used then). */
function useSize() {
    const ref = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ w: 0, h: 0 });
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(() => {
            const r = el.getBoundingClientRect();
            setSize({ w: Math.round(r.width), h: Math.round(r.height) });
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    return { ref, w: size.w || 600, h: size.h || 220 };
}

const isNum = (p: string): p is NumProp => (NUM_PROPS as readonly string[]).includes(p);

/**
 * The timeline's Graph view (ROADMAP F4 item 9b): one prop of one object as value over time. Drag a key to move it
 * in time and value (Shift: value only), drag the handles of the selected key to shape the curve of that prop only
 * (`Keyframe.curves`), or pick Auto / Linear / Ease / Hold. Arrow keys nudge a focused key.
 */
export function GraphEditor({ selectedIds }: { selectedIds: string[] }) {
    const s = useStore(
        useShallow((st) => ({
            tracks: st.tracks,
            duration: st.animDuration,
            fps: st.animFps,
            time: st.currentTime,
            selected: st.selectedKeyframes,
        })),
    );
    const a = useStore(
        useShallow((st) => ({
            update: st.updateKeyframe,
            setCurve: st.setKeyCurve,
            select: st.selectKeyframe,
        })),
    );
    const unit = useUnit();
    const size = useSize();
    const svgRef = useRef<SVGSVGElement>(null);
    const drag = useRef<Drag | null>(null);
    const [pick, setPick] = useState<NumProp | null>(null);

    const all = Object.values(s.tracks).filter((t) => t.keyframes.length);
    const track: Track | undefined =
        selectedIds.map((id) => s.tracks[id]).find((t) => t?.keyframes.length) ?? all[0];
    const props = track ? usedProps(track).filter(isNum) : [];
    const prop = pick && props.includes(pick) ? pick : props[0];
    const liveBox = useMemo(
        () => (track && prop ? graphBox(track, prop, s.duration, s.fps, size.w, size.h) : null),
        [track, prop, s.duration, s.fps, size.w, size.h],
    );

    if (!track || !prop || !liveBox) {
        return (
            <p className="px-3 py-6 text-center text-[11px] text-ink-muted">
                Select an animated object to see its curves.
            </p>
        );
    }
    // the box stays put while dragging, so the axes do not move under the pointer
    const box = drag.current?.box ?? liveBox;
    const keys = propKeys(track, prop);
    const selId = s.selected.find((r) => r.objectId === track.objectId)?.keyframeId;
    const sel = keys.findIndex((k) => k.id === selId);
    const f = propField(prop, unit);
    const frame = 1000 / s.fps;
    const label = (k: Keyframe) =>
        `${PROP_LABELS[prop]} ${+f.show(k.props[prop] as number).toFixed(f.precision)} ${f.unit} at ${timecode(k.time, s.fps)}`;

    const point = (e: PointerEvent) => {
        const r = svgRef.current!.getBoundingClientRect();
        return { t: fromX(box, e.clientX - r.left), v: fromY(box, e.clientY - r.top) };
    };
    const moveKey = (k: Keyframe, time: number, value: number) =>
        a.update(track.objectId, k.id, {
            time: Math.min(s.duration, Math.max(0, Math.round(time / frame) * frame)),
            props: { [prop]: Math.round(value * 1000) / 1000 },
        });
    const onMove = (e: PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        const p = point(e);
        if (d.kind === 'key') {
            moveKey(d.key, e.shiftKey ? d.key.time : p.t, p.v);
            return;
        }
        const bz = bezierFromHandle(d.a, d.b, prop, d.bz, d.kind, p.t, p.v);
        if (!bz) return;
        d.bz = bz;
        const easing = (d.a.curves?.[prop] ?? d.a).easing;
        a.setCurve(track.objectId, d.a.id, prop, { easing, bezier: bz }, `graph:${d.a.id}`);
    };
    const start = (e: PointerEvent, d: Drag) => {
        e.stopPropagation();
        svgRef.current?.setPointerCapture?.(e.pointerId);
        drag.current = d;
    };
    const nudge = (k: Keyframe, key: string, big: boolean) => {
        const n = big ? 10 : 1;
        const v = k.props[prop] as number;
        if (key === 'ArrowUp' || key === 'ArrowDown') {
            const step = f.store(f.show(v) + (key === 'ArrowUp' ? n : -n) * f.step) - v;
            moveKey(k, k.time, v + step);
        } else moveKey(k, k.time + (key === 'ArrowRight' ? n : -n) * frame, v);
    };

    // handles: the selected key's incoming and outgoing segments
    const handles: {
        which: 'out' | 'in';
        a: Keyframe;
        b: Keyframe;
        bz: Bezier;
        at: readonly number[];
        from: Keyframe;
    }[] = [];
    if (sel >= 0) {
        for (const [i, which] of [
            [sel - 1, 'in'],
            [sel, 'out'],
        ] as const) {
            const ka = keys[i];
            const kb = keys[i + 1];
            const bz = ka && kb ? segmentBezier(ka, prop) : null;
            if (!ka || !kb || !bz) continue;
            const at = handlePoints(ka, kb, prop, bz)[which];
            handles.push({ which, a: ka, b: kb, bz, at, from: which === 'out' ? ka : kb });
        }
    }
    const segKey = sel >= 0 && sel < keys.length - 1 ? keys[sel] : null;

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <GraphToolbar
                props={props}
                prop={prop}
                onProp={setPick}
                label={track.label}
                onCurve={segKey ? (c) => a.setCurve(track.objectId, segKey.id, prop, c) : undefined}
            />
            <div ref={size.ref} className="relative min-h-0 flex-1 border-t an-bd">
                <svg
                    ref={svgRef}
                    width={box.w}
                    height={box.h}
                    className="absolute inset-0 touch-none select-none"
                    role="group"
                    aria-label={`Graph of ${PROP_LABELS[prop]} for ${track.label}`}
                    onPointerMove={onMove}
                    onPointerUp={() => (drag.current = null)}
                    onPointerCancel={() => (drag.current = null)}
                >
                    {[box.v0, (box.v0 + box.v1) / 2, box.v1].map((v) => (
                        <g key={v} className="text-ink-muted">
                            <line
                                x1={0}
                                x2={box.w}
                                y1={toY(box, v)}
                                y2={toY(box, v)}
                                stroke="currentColor"
                                strokeOpacity={0.15}
                            />
                            <text
                                x={box.w - 4}
                                textAnchor="end"
                                y={toY(box, v) - 3}
                                fontSize={10}
                                fill="currentColor"
                            >
                                {+f.show(v).toFixed(f.precision)} {f.unit}
                            </text>
                        </g>
                    ))}
                    <line
                        x1={toX(box, s.time)}
                        x2={toX(box, s.time)}
                        y1={0}
                        y2={box.h}
                        className="stroke-danger"
                    />
                    <polyline
                        points={curvePoints(track, prop, box)}
                        fill="none"
                        strokeWidth={2}
                        className="stroke-primary-500"
                    />
                    {handles.map((hd) => (
                        <g key={hd.which}>
                            <line
                                x1={toX(box, hd.from.time)}
                                y1={toY(box, hd.from.props[prop] as number)}
                                x2={toX(box, hd.at[0])}
                                y2={toY(box, hd.at[1])}
                                className="stroke-accent-500"
                            />
                            <rect
                                role="button"
                                aria-label={`Curve handle ${hd.which === 'out' ? 'leaving' : 'arriving at'} the key`}
                                x={toX(box, hd.at[0]) - 4}
                                y={toY(box, hd.at[1]) - 4}
                                width={8}
                                height={8}
                                className="cursor-grab fill-accent-500"
                                onPointerDown={(e) =>
                                    start(e, {
                                        kind: hd.which,
                                        a: hd.a,
                                        b: hd.b,
                                        bz: hd.bz,
                                        box: liveBox,
                                    })
                                }
                            />
                        </g>
                    ))}
                    {keys.map((k) => (
                        <circle
                            key={k.id}
                            role="button"
                            tabIndex={0}
                            aria-label={label(k)}
                            aria-pressed={k.id === selId}
                            cx={toX(box, k.time)}
                            cy={toY(box, k.props[prop] as number)}
                            r={k.id === selId ? 6 : 5}
                            className={
                                k.id === selId
                                    ? 'cursor-grab fill-danger'
                                    : 'cursor-grab fill-primary-500'
                            }
                            stroke="white"
                            strokeWidth={1.5}
                            onPointerDown={(e) => {
                                a.select({ objectId: track.objectId, keyframeId: k.id });
                                start(e, { kind: 'key', key: k, box: liveBox });
                            }}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter')
                                    a.select({ objectId: track.objectId, keyframeId: k.id });
                                else if (e.key.startsWith('Arrow')) {
                                    e.preventDefault();
                                    nudge(k, e.key, e.shiftKey);
                                }
                            }}
                        >
                            <title>{label(k)}</title>
                        </circle>
                    ))}
                </svg>
            </div>
        </div>
    );
}

export default GraphEditor;
