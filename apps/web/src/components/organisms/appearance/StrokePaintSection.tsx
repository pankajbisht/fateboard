import { useStore } from '@store';
import type { SelectionStyle } from '@hooks/useSelectionStyle';
import { gradientOfKind, type FillKind, type GradientFill } from '@/lib/fillStyle';
import { Select } from '../../atoms/Select';
import { Field } from '../../molecules/Field';
import { PaintTargetSwatch } from '../../molecules/PaintTargetSwatch';
import { PanelSection } from '../../molecules/PanelSection';
import { GradientControls } from './GradientControls';

const STROKE_TYPES: { value: FillKind; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'solid', label: 'Solid' },
    { value: 'linear', label: 'Linear gradient' },
    { value: 'radial', label: 'Radial gradient' },
    { value: 'conic', label: 'Conic gradient' },
];

/** Fill & Shadow "Stroke": what the stroke is painted with. Width and dashes stay in the footer. */
export function StrokePaintSection({
    style,
    refresh,
}: {
    style: SelectionStyle;
    refresh: () => void;
}) {
    const setStroke = useStore((s) => s.setStroke);
    const toggleStroke = useStore((s) => s.toggleStroke);
    const applyGradientStroke = useStore((s) => s.applyGradientStroke);
    const { stroke } = style;
    const kind: FillKind = style.strokeWidth > 0 ? stroke.kind : 'none';

    const gradient = (g: GradientFill, history = true) => {
        applyGradientStroke(g, { history });
        refresh();
    };
    const setKind = (next: FillKind) => {
        if (next === kind) return;
        if (next === 'none')
            toggleStroke(); // a visible stroke: the toggle removes it
        else if (next !== 'solid') gradient(gradientOfKind(next, stroke));
        else if (kind === 'none') toggleStroke();
        else setStroke(stroke.gradient?.stops[0]?.color ?? '#000000');
        refresh();
    };

    return (
        <PanelSection title="Stroke">
            <Select<FillKind>
                aria-label="Stroke type"
                value={kind}
                onChange={setKind}
                options={STROKE_TYPES}
            />
            {kind === 'solid' && (
                <Field label="Color" inline>
                    <PaintTargetSwatch
                        id="stroke-solid"
                        label="Stroke color"
                        value={stroke.color ?? '#000000'}
                        onChange={(c) => {
                            setStroke(c);
                            refresh();
                        }}
                    />
                </Field>
            )}
            {kind !== 'none' && stroke.gradient && (
                <GradientControls id="stroke" gradient={stroke.gradient} onChange={gradient} />
            )}
        </PanelSection>
    );
}
