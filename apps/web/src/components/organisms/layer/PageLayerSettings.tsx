import { SliderField } from '@/components/molecules/LabeledSlider';
import { SwitchField } from '@/components/molecules/LabeledToggle';
import { SelectField } from '@/components/molecules/SelectField';
import { LAYER_BLENDS, type DocLayer, type LayerBlend } from '@/lib/canvas/docLayers';
import { useStore } from '@store';
import { Button } from '@/components/atoms/Button';

const BLEND_OPTIONS = LAYER_BLENDS.map((b) => ({
    value: b,
    label: b.charAt(0).toUpperCase() + b.slice(1).replace('-', ' '),
}));

/** Settings of the active page layer / folder: opacity, blend, clipping, reference. */
export function PageLayerSettings({
    layer,
    onUpdate,
}: {
    layer: DocLayer;
    onUpdate: (patch: Partial<DocLayer>) => void;
}) {
    const isLayer = layer.kind === 'layer';
    const maskEditing = useStore((s) => s.maskEditLayerId === layer.id);
    const setMaskEditing = useStore((s) => s.setMaskEditing);
    const clearMask = useStore((s) => s.clearLayerMask);
    return (
        <div className="space-y-2 border-t border-line px-3 py-2">
            <SliderField
                label="Opacity"
                min={0}
                max={100}
                unit="%"
                value={Math.round(layer.opacity * 100)}
                onChange={(v) => onUpdate({ opacity: v / 100 })}
            />
            <SelectField<LayerBlend>
                label="Blend"
                inline
                options={BLEND_OPTIONS}
                value={layer.blend}
                onChange={(blend) => onUpdate({ blend })}
            />
            {isLayer && (
                <SwitchField
                    label="Clip to layer below"
                    checked={layer.clip}
                    onChange={(clip) => onUpdate({ clip })}
                />
            )}
            {isLayer && (
                <SwitchField
                    label="Reference layer"
                    hint="The paint bucket fills using only reference layers"
                    checked={layer.reference}
                    onChange={(reference) => onUpdate({ reference })}
                />
            )}
            {isLayer && (
                <SwitchField
                    label="Lock transparency"
                    hint="New strokes paint only where this layer already has paint"
                    checked={layer.alphaLock}
                    onChange={(alphaLock) => onUpdate({ alphaLock })}
                />
            )}
            {isLayer && (
                <div className="space-y-1">
                    <SwitchField
                        label="Paint mask"
                        hint="While on, what you draw on this layer hides it (shown in red). Delete mask strokes to show it again."
                        checked={maskEditing}
                        onChange={(on) => setMaskEditing(on ? layer.id : null)}
                    />
                    <Button size="sm" variant="secondary" onClick={() => clearMask(layer.id)}>
                        Delete mask
                    </Button>
                </div>
            )}
        </div>
    );
}
