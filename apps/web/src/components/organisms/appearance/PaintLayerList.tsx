import clsx from 'clsx';
import { useState, type ReactNode } from 'react';
import { useStore } from '@store';
import { useT } from '@hooks/useT';
import type { SelectionStyle } from '@hooks/useSelectionStyle';
import { gradientCss, gradientOfKind, type GradientFill } from '@/lib/fillStyle';
import {
    MAX_PAINTS,
    MAX_STROKE_LAYER,
    paintId,
    type PaintLayer,
    type StrokeLayer,
} from '@/lib/paintStack';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import { Select } from '../../atoms/Select';
import { Field } from '../../molecules/Field';
import { SliderField } from '../../molecules/LabeledSlider';
import { PaintTargetSwatch } from '../../molecules/PaintTargetSwatch';
import { PanelSection } from '../../molecules/PanelSection';
import { GradientControls } from './GradientControls';

type Kind = 'solid' | GradientFill['type'];
/** The extra fills or strokes: one row each (show, open, up, down, delete), the open one with its settings. */
function LayerList<T extends PaintLayer>({
    noun,
    layers,
    onChange,
    more,
}: {
    noun: 'fill' | 'stroke';
    layers: T[];
    onChange: (next: T[], history?: boolean) => void;
    more?: (layer: T, patch: (p: Partial<T>, history?: boolean) => void) => ReactNode;
}) {
    const t = useT();
    const [openId, setOpenId] = useState<string | null>(null);
    const kinds: { value: Kind; label: string }[] = [
        { value: 'solid', label: t('appearance.solid', 'Solid') },
        { value: 'linear', label: t('appearance.linearGradient', 'Linear gradient') },
        { value: 'radial', label: t('appearance.radialGradient', 'Radial gradient') },
        { value: 'conic', label: t('appearance.conicGradient', 'Conic gradient') },
    ];

    return (
        <ul className="flex flex-col gap-2">
            {layers.map((layer, i) => {
                const name =
                    noun === 'fill'
                        ? t('appearance.extraFill', 'Extra fill {n}', { n: i + 1 })
                        : t('appearance.extraStroke', 'Extra stroke {n}', { n: i + 1 });
                const open = layer.id === openId || layers.length === 1;
                const patch = (p: Partial<T>, history = true) =>
                    onChange(
                        layers.map((l) => (l === layer ? { ...l, ...p } : l)),
                        history,
                    );
                const move = (to: number) => {
                    const next = layers.filter((l) => l !== layer);
                    next.splice(to, 0, layer);
                    onChange(next);
                };
                return (
                    <li
                        key={layer.id}
                        className="flex flex-col gap-3 rounded-md border border-line p-2"
                    >
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                aria-expanded={open}
                                onClick={() => setOpenId(open ? null : layer.id)}
                                className="flex min-w-0 flex-1 items-center gap-2 rounded text-left text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400/60"
                            >
                                <span
                                    aria-hidden
                                    className={clsx(
                                        'size-5 shrink-0 rounded border border-line-strong',
                                        layer.hidden && 'opacity-40',
                                    )}
                                    style={{
                                        background: layer.gradient
                                            ? gradientCss(layer.gradient, 45)
                                            : layer.color,
                                    }}
                                />
                                <span className="truncate">{name}</span>
                            </button>
                            <IconButton
                                icon={<Icon name={layer.hidden ? 'eye-slash' : 'eye'} />}
                                aria-label={
                                    layer.hidden
                                        ? t('appearance.showNamed', 'Show {name}', { name })
                                        : t('appearance.hideNamed', 'Hide {name}', { name })
                                }
                                title={
                                    layer.hidden
                                        ? t('appearance.show', 'Show')
                                        : t('appearance.hide', 'Hide')
                                }
                                onClick={() => patch({ hidden: !layer.hidden } as Partial<T>)}
                            />
                            <IconButton
                                icon={<Icon name="chevron-up" />}
                                aria-label={t('appearance.moveUpNamed', 'Move {name} up', { name })}
                                title={t('appearance.moveUp', 'Move up')}
                                disabled={i === 0}
                                onClick={() => move(i - 1)}
                            />
                            <IconButton
                                icon={<Icon name="trash-can" />}
                                tone="danger"
                                aria-label={t('appearance.deleteNamed', 'Delete {name}', { name })}
                                title={t('appearance.delete', 'Delete')}
                                onClick={() => onChange(layers.filter((l) => l !== layer))}
                            />
                        </div>
                        {open && (
                            <>
                                <Select<Kind>
                                    aria-label={t('appearance.typeNamed', '{name} type', { name })}
                                    value={layer.gradient?.type ?? 'solid'}
                                    options={kinds}
                                    onChange={(kind) =>
                                        patch({
                                            color: layer.gradient?.stops[0]?.color ?? layer.color,
                                            gradient:
                                                kind === 'solid'
                                                    ? null
                                                    : gradientOfKind(kind, layer),
                                        } as Partial<T>)
                                    }
                                />
                                {layer.gradient ? (
                                    <GradientControls
                                        id={layer.id}
                                        gradient={layer.gradient}
                                        onChange={(gradient, history) =>
                                            patch({ gradient } as Partial<T>, history)
                                        }
                                    />
                                ) : (
                                    <Field label={t('appearance.color', 'Color')} inline>
                                        <PaintTargetSwatch
                                            id={`paint-${layer.id}`}
                                            label={t('appearance.colorNamed', '{name} color', {
                                                name,
                                            })}
                                            value={layer.color}
                                            onChange={(color) => patch({ color } as Partial<T>)}
                                        />
                                    </Field>
                                )}
                                {more?.(layer, patch)}
                                <SliderField
                                    label={t('appearance.opacityNamed', '{name} opacity', { name })}
                                    min={0}
                                    max={100}
                                    step={1}
                                    unit="%"
                                    value={Math.round(layer.opacity * 100)}
                                    onChange={(v) =>
                                        patch({ opacity: v / 100 } as Partial<T>, false)
                                    }
                                    onCommit={(v) => patch({ opacity: v / 100 } as Partial<T>)}
                                />
                            </>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

type Props = { style: SelectionStyle; refresh: () => void };

function AddPaint({
    label,
    count,
    onClick,
}: {
    label: string;
    count: number;
    onClick: () => void;
}) {
    const t = useT();
    return (
        <IconButton
            icon={<Icon name="plus" />}
            aria-label={label}
            title={
                count < MAX_PAINTS
                    ? label
                    : t('appearance.atMost', '{max} at most', { max: MAX_PAINTS })
            }
            disabled={count >= MAX_PAINTS}
            onClick={onClick}
        />
    );
}

/** "More fills": painted over the object's own fill. */
export function FillLayersSection({ style, refresh }: Props) {
    const t = useT();
    const setExtraFills = useStore((s) => s.setExtraFills);
    const { fills } = style.stack;
    if (!style.support.fills) return null;
    const apply = (next: PaintLayer[], history = true) => {
        setExtraFills(next, { history });
        refresh();
    };
    const fresh = (): PaintLayer => ({
        id: paintId(),
        opacity: 0.5,
        color: '#22a7ff',
        gradient: null,
    });
    return (
        <PanelSection
            title={t('appearance.moreFills', 'More fills')}
            description={t(
                'appearance.moreFillsHint',
                'Painted over the fill, the first one on top.',
            )}
            actions={
                <AddPaint
                    label={t('appearance.addFill', 'Add fill layer')}
                    count={fills.length}
                    onClick={() => apply([fresh(), ...fills])}
                />
            }
        >
            {fills.length > 0 && <LayerList noun="fill" layers={fills} onChange={apply} />}
        </PanelSection>
    );
}

/** "More strokes": painted behind the object's own stroke, each new one wider. */
export function StrokeLayersSection({ style, refresh }: Props) {
    const t = useT();
    const setExtraStrokes = useStore((s) => s.setExtraStrokes);
    const { strokes } = style.stack;
    if (!style.support.strokes) return null;
    const apply = (next: StrokeLayer[], history = true) => {
        setExtraStrokes(next, { history });
        refresh();
    };
    const fresh = (): StrokeLayer => {
        const widest = Math.max(style.strokeWidth, ...strokes.map((s) => s.width));
        const width = Math.min(MAX_STROKE_LAYER, widest + 8);
        return { id: paintId(), opacity: 1, color: '#22a7ff', gradient: null, width };
    };
    return (
        <PanelSection
            title={t('appearance.moreStrokes', 'More strokes')}
            description={t(
                'appearance.moreStrokesHint',
                'Painted behind the stroke, the first one on top.',
            )}
            actions={
                <AddPaint
                    label={t('appearance.addStroke', 'Add stroke layer')}
                    count={strokes.length}
                    onClick={() => apply([...strokes, fresh()])}
                />
            }
        >
            {strokes.length > 0 && (
                <LayerList
                    noun="stroke"
                    layers={strokes}
                    onChange={apply}
                    more={(layer, patch) => (
                        <SliderField
                            label={t('appearance.strokeLayerWidth', 'Stroke layer width')}
                            min={0}
                            max={100}
                            step={1}
                            unit="px"
                            value={layer.width}
                            onChange={(width) => patch({ width }, false)}
                            onCommit={(width) => patch({ width })}
                        />
                    )}
                />
            )}
        </PanelSection>
    );
}
