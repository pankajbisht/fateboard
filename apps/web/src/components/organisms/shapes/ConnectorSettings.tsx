import { useState } from 'react';
import { useStore } from '@store';
import type { ConnectorMode, ConnectorStylePatch } from '@/lib/utils/shapeConnectors';
import { connectorLabelOf } from '@/lib/utils/connectorLabels';
import Input from '../../atoms/Input';
import { EmptyState } from '../../molecules/EmptyState';
import { Field } from '../../molecules/Field';
import { SliderField } from '../../molecules/LabeledSlider';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PaintTargetSwatch } from '../../molecules/PaintTargetSwatch';
import { PanelSection } from '../../molecules/PanelSection';
import { SegmentedControl } from '../../molecules/SegmentedControl';
import { SelectField } from '../../molecules/SelectField';

/** Shapes › Connectors: style and label of the selected connector. */
export function ConnectorSettings() {
    const connector = useStore((s) => s.activeConnector);
    const updateConnectorStyle = useStore((s) => s.updateConnectorStyle);
    const [, setTick] = useState(0);
    const patch = (change: ConnectorStylePatch) => {
        updateConnectorStyle(change);
        setTick((t) => t + 1); // the connector is a live Fabric object: read it again
    };

    const data = connector?.connectorData;
    if (!connector || !data)
        return (
            <EmptyState
                icon="share-nodes"
                title="No connector selected"
                description="Click a connector on the canvas to edit its style here."
            />
        );

    return (
        <PanelSection title="Selected connector">
            <SegmentedControl
                aria-label="Connector style"
                size="sm"
                value={data.mode}
                onChange={(m) => patch({ mode: m as ConnectorMode })}
                options={[
                    { value: 'simple', label: 'Straight' },
                    { value: 'elbow', label: 'Elbow' },
                    { value: 'smooth', label: 'Smooth' },
                ]}
            />

            <Field label="Label">
                <Input
                    aria-label="Connector label"
                    placeholder="Yes, No, 1..n"
                    maxLength={120}
                    value={connectorLabelOf(connector.canvas, connector)?.text ?? ''}
                    onChange={(e) => patch({ label: e.target.value })}
                />
            </Field>

            <SelectField
                inline
                label="Arrows"
                value={data.arrow}
                onChange={(v) => patch({ arrow: v })}
                options={[
                    { value: 'none', label: 'None' },
                    { value: 'end', label: 'End' },
                    { value: 'both', label: 'Both ends' },
                ]}
            />

            <div className="flex items-center justify-between gap-2">
                <PaintTargetSwatch
                    id="connector-stroke"
                    label="Connector color"
                    value={String(connector.stroke || '#111827')}
                    showLabel
                    onChange={(hex) => patch({ stroke: hex })}
                />
            </div>
            <LabeledToggle
                label="Dashed"
                checked={!!connector.strokeDashArray?.length}
                onChange={(v) => patch({ dashed: v })}
            />

            <SliderField
                label="Width"
                min={1}
                max={12}
                unit="px"
                value={connector.strokeWidth || 2}
                onChange={(v) => patch({ strokeWidth: v })}
            />
        </PanelSection>
    );
}
