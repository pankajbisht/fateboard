import clsx from 'clsx';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { gradientCss, type GradientStop } from '@/lib/fillStyle';
import { useT } from '@hooks/useT';

const pct = (v: number) => Math.round(v * 100);

/**
 * Gradient preview with draggable color stops (Figma-style): click a stop to select it, drag it to
 * move, click the bar to add one, arrow keys nudge the selected stop.
 */
export function StopBar({
    stops,
    selected,
    onSelect,
    onMove,
    onCommit,
    onAdd,
}: {
    stops: GradientStop[];
    selected: number;
    onSelect: (i: number) => void;
    onMove: (i: number, offset: number) => void;
    onCommit: () => void;
    onAdd: (offset: number) => void;
}) {
    const t = useT();
    const barRef = useRef<HTMLDivElement>(null);
    const drag = useRef<number | null>(null);

    const offsetAt = (clientX: number) => {
        const r = barRef.current?.getBoundingClientRect();
        if (!r || r.width === 0) return 0.5;
        return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    };

    const onKey = (e: KeyboardEvent, i: number) => {
        const step = e.shiftKey ? 0.1 : 0.01;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            onMove(i, stops[i].offset + (e.key === 'ArrowRight' ? step : -step));
        }
    };

    return (
        <div className="relative pb-3 pt-1">
            <div
                ref={barRef}
                role="presentation"
                title={t('appearance.clickToAdd', 'Click to add a color stop')}
                className="h-6 cursor-copy rounded-md border border-line-strong"
                style={{ background: gradientCss({ stops }) }}
                onPointerDown={(e) => {
                    if (e.target === barRef.current) onAdd(offsetAt(e.clientX));
                }}
            />
            {stops.map((s, i) => (
                <button
                    key={i}
                    type="button"
                    aria-label={t('appearance.stopAt', 'Color stop {n} at {at}%', {
                        n: i + 1,
                        at: pct(s.offset),
                    })}
                    aria-pressed={i === selected}
                    onClick={() => onSelect(i)}
                    onKeyDown={(e) => onKey(e, i)}
                    onKeyUp={onCommit}
                    onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
                        e.stopPropagation();
                        onSelect(i);
                        drag.current = i;
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                    }}
                    onPointerMove={(e) => drag.current === i && onMove(i, offsetAt(e.clientX))}
                    onPointerUp={() => {
                        if (drag.current !== null) onCommit();
                        drag.current = null;
                    }}
                    style={{ left: `${s.offset * 100}%`, background: s.color }}
                    className={clsx(
                        'absolute top-4 h-4 w-4 -translate-x-1/2 cursor-ew-resize touch-none rounded-full border-2 shadow-sm',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400/60',
                        i === selected
                            ? 'border-primary-600 ring-2 ring-primary-200'
                            : 'border-surface',
                    )}
                />
            ))}
        </div>
    );
}
