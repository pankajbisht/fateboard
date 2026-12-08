import { SliderField } from '@/components/molecules/LabeledSlider';
import { SwitchField } from '@/components/molecules/LabeledToggle';
import { SelectField } from '@/components/molecules/SelectField';
import { LAYER_BLENDS, type DocLayer, type LayerBlend } from '@/lib/canvas/docLayers';
import { useStore } from '@store';
import { useT } from '@hooks/useT';
import { Button } from '@/components/atoms/Button';

/** Settings of the active page layer / folder: opacity, blend, clipping, reference. */
export function PageLayerSettings({
    layer,
    onUpdate,
}: {
    layer: DocLayer;
    onUpdate: (patch: Partial<DocLayer>) => void;
}) {
    const t = useT();
    const isLayer = layer.kind === 'layer';
    const maskEditing = useStore((s) => s.maskEditLayerId === layer.id);
    const setMaskEditing = useStore((s) => s.setMaskEditing);
    const clearMask = useStore((s) => s.clearLayerMask);
    const blendOptions = LAYER_BLENDS.map((b) => ({
        value: b,
        label: t(`layers.blend.${b}`, b.charAt(0).toUpperCase() + b.slice(1).replace('-', ' ')),
    }));
    return (
        <div className="space-y-2 border-t border-line px-3 py-2">
            <SliderField
                label={t('layers.opacity', 'Opacity')}
                min={0}
                max={100}
                unit="%"
                value={Math.round(layer.opacity * 100)}
                onChange={(v) => onUpdate({ opacity: v / 100 })}
            />
            <SelectField<LayerBlend>
                label={t('layers.blendLabel', 'Blend')}
                inline
                options={blendOptions}
                value={layer.blend}
                onChange={(blend) => onUpdate({ blend })}
            />
            {isLayer && (
                <SwitchField
                    label={t('layers.clip', 'Clip to layer below')}
                    checked={layer.clip}
                    onChange={(clip) => onUpdate({ clip })}
                />
            )}
            {isLayer && (
                <SwitchField
                    label={t('layers.reference', 'Reference layer')}
                    hint={t(
                        'layers.referenceHint',
                        'The paint bucket fills using only reference layers',
                    )}
                    checked={layer.reference}
                    onChange={(reference) => onUpdate({ reference })}
                />
            )}
            {isLayer && (
                <SwitchField
                    label={t('layers.alphaLock', 'Lock transparency')}
                    hint={t(
                        'layers.alphaLockHint',
                        'New strokes paint only where this layer already has paint',
                    )}
                    checked={layer.alphaLock}
                    onChange={(alphaLock) => onUpdate({ alphaLock })}
                />
            )}
            {isLayer && (
                <div className="space-y-1">
                    <SwitchField
                        label={t('layers.mask', 'Paint mask')}
                        hint={t(
                            'layers.maskHint',
                            'While on, what you draw on this layer hides it (shown in red). Delete mask strokes to show it again.',
                        )}
                        checked={maskEditing}
                        onChange={(on) => setMaskEditing(on ? layer.id : null)}
                    />
                    <Button size="sm" variant="secondary" onClick={() => clearMask(layer.id)}>
                        {t('layers.deleteMask', 'Delete mask')}
                    </Button>
                </div>
            )}
        </div>
    );
}
