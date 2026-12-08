import { useEffect, useState } from 'react';
import { useStore } from '@store';
import { useT } from '@hooks/useT';
import {
    GRADIENT_PRESETS,
    gradientCss,
    insertStop,
    reverseStops,
    sortStops,
    type GradientFill,
    type GradientStop,
} from '@/lib/fillStyle';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import { Field } from '../../molecules/Field';
import { SliderField } from '../../molecules/LabeledSlider';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PaintTargetSwatch } from '../../molecules/PaintTargetSwatch';
import { StopBar } from './StopBar';

const pct = (v: number) => Math.round(v * 100);

/** Edits one gradient: stops, direction / center, presets. Used for fills, strokes and their extra layers. */
export function GradientControls({
    id = 'gradient',
    gradient,
    onChange,
    onCanvas = false,
}: {
    /** Unique per gradient on show: names its palette target. */
    id?: string;
    gradient: GradientFill;
    onChange: (g: GradientFill, history?: boolean) => void;
    /** Offer "Edit on canvas": only the object's own fill has handles. */
    onCanvas?: boolean;
}) {
    const t = useT();
    const [selected, setSelected] = useState(0);
    const editing = useStore((s) => (s as { gradientEditing?: boolean }).gradientEditing ?? false);
    const setGradientEditing = useStore((s) => s.setGradientEditing);
    const stops = gradient.stops;
    const sel = Math.min(selected, stops.length - 1);

    useEffect(() => {
        if (selected > stops.length - 1) setSelected(stops.length - 1);
    }, [selected, stops.length]);

    const setStops = (next: GradientStop[], history = true) =>
        onChange({ ...gradient, stops: next }, history);
    const moveStop = (i: number, offset: number, history = false) => {
        const moving = { ...stops[i], offset: Math.min(1, Math.max(0, offset)) };
        const next = sortStops(stops.map((s, k) => (k === i ? moving : s)));
        setSelected(
            next.indexOf(next.find((s) => s.offset === moving.offset && s.color === moving.color)!),
        );
        setStops(next, history);
    };
    const addStop = (offset: number) => {
        const { stops: next, index } = insertStop(stops, offset);
        setSelected(index);
        setStops(next);
    };

    return (
        <>
            <StopBar
                stops={stops}
                selected={sel}
                onSelect={setSelected}
                onMove={(i, o) => moveStop(i, o)}
                onCommit={() => setStops(stops)}
                onAdd={addStop}
            />

            <div className="flex items-center gap-1">
                <PaintTargetSwatch
                    id={`${id}-stop`}
                    label={t('appearance.stopColor', 'Stop {n} color', { n: sel + 1 })}
                    value={stops[sel]?.color ?? '#000000'}
                    showLabel
                    onChange={(color) =>
                        setStops(stops.map((s, k) => (k === sel ? { ...s, color } : s)))
                    }
                    className="flex-1"
                />
                <IconButton
                    icon={<Icon name="plus" />}
                    aria-label={t('appearance.addStop', 'Add color stop')}
                    title={t('appearance.addStop', 'Add color stop')}
                    onClick={() => {
                        const next = stops[sel + 1] ?? stops[sel - 1];
                        addStop(next ? (stops[sel].offset + next.offset) / 2 : 0.5);
                    }}
                />
                <IconButton
                    icon={<Icon name="trash-can" />}
                    tone="danger"
                    aria-label={t('appearance.deleteStop', 'Delete color stop')}
                    title={t('appearance.deleteStopHint', 'Delete color stop (a gradient needs 2)')}
                    disabled={stops.length <= 2}
                    onClick={() => {
                        setSelected(Math.max(0, sel - 1));
                        setStops(stops.filter((_, k) => k !== sel));
                    }}
                />
                <IconButton
                    icon={<Icon name="arrows-left-right" />}
                    aria-label={t('appearance.reverse', 'Reverse gradient')}
                    title={t('appearance.reverse', 'Reverse gradient')}
                    onClick={() => {
                        setSelected(stops.length - 1 - sel);
                        setStops(reverseStops(stops));
                    }}
                />
            </div>

            <SliderField
                label={t('appearance.stopPosition', 'Stop position')}
                min={0}
                max={100}
                step={1}
                unit="%"
                value={pct(stops[sel]?.offset ?? 0)}
                onChange={(v) => moveStop(sel, v / 100)}
                onCommit={(v) => moveStop(sel, v / 100, true)}
            />

            {gradient.type !== 'radial' && (
                <div className="flex items-end gap-1">
                    <SliderField
                        label={t('appearance.angle', 'Angle')}
                        min={0}
                        max={359}
                        step={1}
                        unit="°"
                        value={Math.round(gradient.angle)}
                        defaultValue={90}
                        onChange={(angle) => onChange({ ...gradient, angle }, false)}
                        onCommit={(angle) => onChange({ ...gradient, angle })}
                        className="flex-1"
                    />
                    <IconButton
                        icon={<Icon name="rotate" />}
                        aria-label={t('appearance.rotate90', 'Rotate 90°')}
                        title={t('appearance.rotate90', 'Rotate 90°')}
                        onClick={() =>
                            onChange({
                                ...gradient,
                                angle: (Math.round(gradient.angle) + 90) % 360,
                            })
                        }
                    />
                </div>
            )}
            {gradient.type !== 'linear' && (
                <>
                    <SliderField
                        label={t('appearance.centerX', 'Center X')}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        value={pct(gradient.center.x)}
                        defaultValue={50}
                        onChange={(v) =>
                            onChange(
                                { ...gradient, center: { ...gradient.center, x: v / 100 } },
                                false,
                            )
                        }
                        onCommit={(v) =>
                            onChange({ ...gradient, center: { ...gradient.center, x: v / 100 } })
                        }
                    />
                    <SliderField
                        label={t('appearance.centerY', 'Center Y')}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        value={pct(gradient.center.y)}
                        defaultValue={50}
                        onChange={(v) =>
                            onChange(
                                { ...gradient, center: { ...gradient.center, y: v / 100 } },
                                false,
                            )
                        }
                        onCommit={(v) =>
                            onChange({ ...gradient, center: { ...gradient.center, y: v / 100 } })
                        }
                    />
                </>
            )}
            {gradient.type === 'radial' && (
                <SliderField
                    label={t('appearance.size', 'Size')}
                    min={5}
                    max={150}
                    step={1}
                    unit="%"
                    value={pct(gradient.radius)}
                    defaultValue={50}
                    onChange={(v) => onChange({ ...gradient, radius: v / 100 }, false)}
                    onCommit={(v) => onChange({ ...gradient, radius: v / 100 })}
                />
            )}

            {onCanvas && gradient.type !== 'conic' && (
                <LabeledToggle
                    label={t('appearance.editOnCanvas', 'Edit on canvas')}
                    hint={t(
                        'appearance.editOnCanvasHint',
                        'Drag the handles on the object; double-click a stop to remove it.',
                    )}
                    checked={editing}
                    onChange={setGradientEditing}
                />
            )}

            <Field label={t('appearance.presets', 'Presets')}>
                <div className="grid grid-cols-7 gap-1.5">
                    {GRADIENT_PRESETS.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            aria-label={t('appearance.presetNamed', '{name} gradient', {
                                name: t(`appearance.gradientPreset.${p.id}`, p.label),
                            })}
                            title={t(`appearance.gradientPreset.${p.id}`, p.label)}
                            onClick={() => {
                                setSelected(0);
                                setStops(p.stops);
                            }}
                            className="aspect-square cursor-pointer rounded-md border border-line-strong transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400/60"
                            style={{ background: gradientCss(p, 45) }}
                        />
                    ))}
                </div>
            </Field>
        </>
    );
}
