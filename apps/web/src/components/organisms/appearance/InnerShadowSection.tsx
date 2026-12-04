import { useStore } from '@store';
import type { SelectionStyle } from '@hooks/useSelectionStyle';
import type { ShadowStyle } from '@/lib/fillStyle';
import { DEFAULT_INNER_SHADOW } from '@/lib/paintStack';
import { Field } from '../../molecules/Field';
import { SliderField } from '../../molecules/LabeledSlider';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PaintTargetSwatch } from '../../molecules/PaintTargetSwatch';
import { PanelSection } from '../../molecules/PanelSection';

/** Fill & Shadow "Inner shadow": on / off, color, opacity, blur, offset. */
export function InnerShadowSection({
    style,
    refresh,
}: {
    style: SelectionStyle;
    refresh: () => void;
}) {
    const setInnerShadow = useStore((s) => s.setInnerShadow);
    const { inner } = style.stack;
    if (!style.support.inner) return null;

    const apply = (next: ShadowStyle | null, history = true) => {
        setInnerShadow(next, { history });
        refresh();
    };
    const slider = (key: 'blur' | 'offsetX' | 'offsetY', label: string, min: number) =>
        inner && (
            <SliderField
                label={label}
                min={min}
                max={100}
                step={1}
                unit="px"
                value={inner[key]}
                onChange={(v) => apply({ ...inner, [key]: v }, false)}
                onCommit={(v) => apply({ ...inner, [key]: v })}
            />
        );

    return (
        <PanelSection title="Inner shadow">
            <LabeledToggle
                label="Inner shadow"
                checked={!!inner}
                onChange={(on) => apply(on ? DEFAULT_INNER_SHADOW : null)}
            />
            {inner && (
                <>
                    <Field label="Inner shadow color" inline>
                        <PaintTargetSwatch
                            id="inner-shadow-color"
                            label="Inner shadow color"
                            value={inner.color}
                            onChange={(color) => apply({ ...inner, color })}
                        />
                    </Field>
                    <SliderField
                        label="Inner shadow opacity"
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        value={Math.round(inner.opacity * 100)}
                        onChange={(v) => apply({ ...inner, opacity: v / 100 }, false)}
                        onCommit={(v) => apply({ ...inner, opacity: v / 100 })}
                    />
                    {slider('blur', 'Inner shadow blur', 0)}
                    {slider('offsetX', 'Inner offset X', -100)}
                    {slider('offsetY', 'Inner offset Y', -100)}
                </>
            )}
        </PanelSection>
    );
}
