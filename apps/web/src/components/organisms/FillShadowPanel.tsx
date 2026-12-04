import { useStore } from '@store';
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

const FILL_TYPES: { value: FillKind; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'solid', label: 'Solid' },
    { value: 'linear', label: 'Linear' },
    { value: 'radial', label: 'Radial' },
    { value: 'conic', label: 'Conic' },
];

/* -------------------------------- panel ------------------------------- */

/**
 * Right dock "Fill & Shadow": fill type (none / solid / linear / radial / conic) with a full gradient
 * editor, color harmonies of the fill, extra fills and strokes, the stroke's paint, opacity, layer blur, drop and inner shadow. Reads the selection live from the canvas; writes only through
 * store actions (undoable; slider drags preview without undo steps and commit on release).
 */
export function FillShadowPanel() {
    const [style, refresh] = useSelectionStyle();
    const setFill = useStore((s) => s.setFill);
    const applyGradientFill = useStore((s) => s.applyGradientFill);
    const setShadow = useStore((s) => s.setShadow);
    const setGradientEditing = useStore((s) => s.setGradientEditing);

    if (!style) {
        return (
            <EmptyState
                icon="palette"
                title="Nothing selected"
                description="Select a shape or text on the canvas to edit its fill, gradient and shadow."
            />
        );
    }

    const { fill, shadow } = style;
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
                    Changes apply to {style.count} objects.
                </p>
            )}

            {style.canFill && (
                <PanelSection title="Fill">
                    <SegmentedControl<FillKind>
                        aria-label="Fill type"
                        value={fill.kind}
                        onChange={setKind}
                        options={FILL_TYPES}
                    />
                    {fill.kind === 'solid' && (
                        <Field label="Color" inline>
                            <PaintTargetSwatch
                                id="fill-solid"
                                label="Fill color"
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
                <PanelSection title="Color harmony">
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

            <PanelSection title="Shadow">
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
