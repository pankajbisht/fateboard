import { useStore } from '@store';
import { useT } from '@hooks/useT';
import { useSelectionStyle } from '@hooks/useSelectionStyle';
import { gradientOfKind, type FillKind, type GradientFill } from '@/lib/fillStyle';
import { Field } from '../molecules/Field';
import { PanelSection } from '../molecules/PanelSection';
import { SegmentedControl } from '../molecules/SegmentedControl';
import { PaintTargetSwatch } from '../molecules/PaintTargetSwatch';
import { EmptyState } from '../molecules/EmptyState';
import { GradientControls } from './appearance/GradientControls';
import { FillLayersSection, StrokeLayersSection } from './appearance/PaintLayerList';
import { InnerShadowSection } from './appearance/InnerShadowSection';
import { StrokePaintSection } from './appearance/StrokePaintSection';
import { FillHarmony } from './FillHarmony';
import { ShadowControls } from './ShadowControls';
import { LayerEffectsSection } from './LayerEffectsSection';

/* -------------------------------- panel ------------------------------- */

/**
 * Right dock "Fill & Shadow": fill type (none / solid / linear / radial / conic) with a full gradient
 * editor, color harmonies of the fill, extra fills and strokes, the stroke's paint, opacity, layer blur, drop and inner shadow. Reads the selection live from the canvas; writes only through
 * store actions (undoable; slider drags preview without undo steps and commit on release).
 */
export function FillShadowPanel() {
    const t = useT();
    const [style, refresh] = useSelectionStyle();
    const setFill = useStore((s) => s.setFill);
    const applyGradientFill = useStore((s) => s.applyGradientFill);
    const setShadow = useStore((s) => s.setShadow);
    const setGradientEditing = useStore((s) => s.setGradientEditing);

    if (!style) {
        return (
            <EmptyState
                icon="palette"
                title={t('appearance.emptyTitle', 'Nothing selected')}
                description={t(
                    'appearance.emptyHint',
                    'Select a shape or text on the canvas to edit its fill, gradient and shadow.',
                )}
            />
        );
    }

    const { fill, shadow } = style;
    const fillTypes: { value: FillKind; label: string }[] = [
        { value: 'none', label: t('appearance.none', 'None') },
        { value: 'solid', label: t('appearance.solid', 'Solid') },
        { value: 'linear', label: t('appearance.linear', 'Linear') },
        { value: 'radial', label: t('appearance.radial', 'Radial') },
        { value: 'conic', label: t('appearance.conic', 'Conic') },
    ];
    const gradient = (g: GradientFill, history = true) => {
        applyGradientFill(g, { history });
        refresh();
    };

    const setKind = (kind: FillKind) => {
        if (kind !== 'linear' && kind !== 'radial') setGradientEditing(false);
        if (kind === 'none') setFill('rgba(0,0,0,0)');
        else if (kind === 'solid')
            setFill(fill.gradient?.stops[0]?.color ?? fill.color ?? '#d1d5db');
        else gradient(gradientOfKind(kind, fill));
        refresh();
    };

    return (
        <>
            {style.count > 1 && (
                <p className="text-caption text-ink-muted">
                    {t('appearance.many', 'Changes apply to {count} objects.', {
                        count: style.count,
                    })}
                </p>
            )}

            {style.canFill && (
                <PanelSection title={t('appearance.fill', 'Fill')}>
                    <SegmentedControl<FillKind>
                        aria-label={t('appearance.fillType', 'Fill type')}
                        value={fill.kind}
                        onChange={setKind}
                        options={fillTypes}
                    />
                    {fill.kind === 'solid' && (
                        <Field label={t('appearance.color', 'Color')} inline>
                            <PaintTargetSwatch
                                id="fill-solid"
                                label={t('appearance.fillColor', 'Fill color')}
                                value={fill.color ?? '#000000'}
                                onChange={(c) => {
                                    setFill(c);
                                    refresh();
                                }}
                            />
                        </Field>
                    )}
                    {fill.gradient && (
                        <GradientControls gradient={fill.gradient} onChange={gradient} onCanvas />
                    )}
                </PanelSection>
            )}

            {style.canFill && (
                <PanelSection title={t('appearance.harmony', 'Color harmony')}>
                    <FillHarmony
                        fill={fill}
                        onSolid={(c) => {
                            setFill(c);
                            refresh();
                        }}
                        onGradient={gradient}
                    />
                </PanelSection>
            )}

            <FillLayersSection style={style} refresh={refresh} />
            <StrokePaintSection style={style} refresh={refresh} />
            <StrokeLayersSection style={style} refresh={refresh} />

            <LayerEffectsSection style={style} refresh={refresh} />

            <PanelSection title={t('appearance.shadow', 'Shadow')}>
                <ShadowControls
                    shadow={shadow}
                    onChange={(s, history = true) => {
                        setShadow(s, { history });
                        refresh();
                    }}
                />
            </PanelSection>
            <InnerShadowSection style={style} refresh={refresh} />
        </>
    );
}

export default FillShadowPanel;
