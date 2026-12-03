import type { ActiveTextSnapshot } from '@hooks/useActiveText';
import { Field } from '@/components/molecules/Field';
import { SliderField } from '@/components/molecules/LabeledSlider';
import { PaintTargetSwatch } from '@/components/molecules/PaintTargetSwatch';

export type Apply = (props: Record<string, unknown>, history?: boolean) => void;

/** Text panel › Effects › Shadow: color, blur, offset. */
export function TextShadowControls({
    shadow,
    apply,
}: {
    shadow: NonNullable<ActiveTextSnapshot['shadow']>;
    apply: Apply;
}) {
    const set = (patch: Partial<typeof shadow>, history = true) =>
        apply({ shadow: { ...shadow, ...patch } }, history);
    return (
        <>
            <Field label="Shadow color" inline>
                <PaintTargetSwatch
                    id="text-shadow"
                    label="Shadow color"
                    value={shadow.color}
                    onChange={(color) => set({ color })}
                />
            </Field>
            <SliderField
                label="Blur"
                min={0}
                max={50}
                step={1}
                value={shadow.blur}
                defaultValue={8}
                unit="px"
                onChange={(blur) => set({ blur }, false)}
                onCommit={(blur) => set({ blur })}
            />
            <SliderField
                label="Offset X"
                min={-50}
                max={50}
                step={1}
                value={shadow.offsetX}
                defaultValue={3}
                unit="px"
                onChange={(offsetX) => set({ offsetX }, false)}
                onCommit={(offsetX) => set({ offsetX })}
            />
            <SliderField
                label="Offset Y"
                min={-50}
                max={50}
                step={1}
                value={shadow.offsetY}
                defaultValue={3}
                unit="px"
                onChange={(offsetY) => set({ offsetY }, false)}
                onCommit={(offsetY) => set({ offsetY })}
            />
        </>
    );
}
