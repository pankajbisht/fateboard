import type * as fabric from 'fabric';
import { useEffect, useState } from 'react';
import { useStore } from '@store';
import { MAX_GAP, autoLayoutOf, type AutoLayout, type LayoutPart } from '@/lib/canvas/autoLayout';
import { canEnterGroup } from '@/lib/canvas/groupEdit';
import { Field } from '../../molecules/Field';
import { SliderField } from '../../molecules/LabeledSlider';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PanelSection } from '../../molecules/PanelSection';
import { SegmentedControl } from '../../molecules/SegmentedControl';

const DIRECTIONS: { value: AutoLayout['dir']; label: string }[] = [
    { value: 'row', label: 'Row' },
    { value: 'column', label: 'Column' },
];
const ALIGN: { value: AutoLayout['align']; label: string }[] = [
    { value: 'start', label: 'Start' },
    { value: 'center', label: 'Center' },
    { value: 'end', label: 'End' },
];
const EVENTS = [
    'selection:created',
    'selection:updated',
    'selection:cleared',
    'object:modified',
] as const;

/** Auto layout of the selected group: direction, gap, alignment, background with padding. */
export function AutoLayoutSection() {
    const canvas = useStore((s) => s.canvas) as fabric.Canvas | null;
    const setAutoLayout = useStore((s) => s.setAutoLayout);
    const setLayoutFrame = useStore((s) => s.setLayoutFrame);
    const [, redraw] = useState(0);
    const refresh = () => redraw((n) => n + 1);

    useEffect(() => {
        if (!canvas?.on) return;
        const changed = () => redraw((n) => n + 1);
        EVENTS.forEach((name) => canvas.on(name, changed));
        return () => EVENTS.forEach((name) => canvas.off(name, changed));
    }, [canvas]);

    const picked = canvas?.getActiveObjects?.() ?? [];
    const group = picked.length === 1 && canEnterGroup(picked[0]) ? picked[0] : null;
    const layout = autoLayoutOf(group);
    const frame = !!group && (group.getObjects() as LayoutPart[]).some((p) => p.layoutFrame);
    const apply = (patch: Partial<AutoLayout> | null, history = true) => {
        setAutoLayout(patch, { history });
        refresh();
    };
    const slider = (key: 'gap' | 'pad', label: string) =>
        layout && (
            <SliderField
                label={label}
                min={0}
                max={Math.min(MAX_GAP, 200)}
                step={1}
                unit="px"
                value={layout[key]}
                onChange={(v) => apply({ [key]: v }, false)}
                onCommit={(v) => apply({ [key]: v })}
            />
        );

    return (
        <PanelSection
            title="Auto layout"
            description="Keeps a group's parts in a row or column with even gaps, also when a text gets longer."
        >
            <LabeledToggle
                label="Auto layout"
                hint={group || picked.length > 1 ? undefined : 'Select a group or several objects.'}
                disabled={!group && picked.length < 2}
                checked={!!layout}
                onChange={(on) => apply(on ? {} : null)}
            />
            {layout && (
                <>
                    <SegmentedControl
                        aria-label="Direction"
                        value={layout.dir}
                        onChange={(dir) => apply({ dir })}
                        options={DIRECTIONS}
                    />
                    <Field label="Align">
                        <SegmentedControl
                            aria-label="Align parts"
                            value={layout.align}
                            onChange={(align) => apply({ align })}
                            options={ALIGN}
                        />
                    </Field>
                    {slider('gap', 'Gap')}
                    <LabeledToggle
                        label="Background"
                        hint="A rectangle that always fits the parts; color it like any other part."
                        checked={frame}
                        onChange={(on) => {
                            setLayoutFrame(on);
                            refresh();
                        }}
                    />
                    {frame && slider('pad', 'Padding')}
                </>
            )}
        </PanelSection>
    );
}
