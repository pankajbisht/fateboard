import { useStore } from '@store';
import { CAMERA_KINDS, type CameraKind } from '@/animation/camera';
import { Select } from '../../atoms/Select';
import { Field } from '../../molecules/Field';
import { SliderField } from '../../molecules/LabeledSlider';
import { PanelSection } from '../../molecules/PanelSection';

const LABELS: Record<CameraKind, string> = {
    none: 'Still',
    'zoom-in': 'Zoom in',
    'zoom-out': 'Zoom out',
    'pan-left': 'Pan left',
    'pan-right': 'Pan right',
    'pan-up': 'Pan up',
    'pan-down': 'Pan down',
};

/** The open page's camera move for video exports (ROADMAP F4 8b): the board itself never moves. */
export function CameraSection() {
    const move = useStore((s) => s.cameraMove);
    const setMove = useStore((s) => s.setCameraMove);
    return (
        <PanelSection
            title="Camera"
            collapsible
            description="How the video's view moves over this page. Only exports follow it."
        >
            <Field wrap label="Move">
                <Select<CameraKind>
                    aria-label="Camera move"
                    value={move.kind}
                    onChange={(kind) => setMove({ kind })}
                    options={CAMERA_KINDS.map((k) => ({ value: k, label: LABELS[k] }))}
                />
            </Field>
            {move.kind !== 'none' && (
                <SliderField
                    label="Amount"
                    min={5}
                    max={100}
                    unit="%"
                    value={Math.round(move.amount * 100)}
                    onChange={(v) => setMove({ amount: v / 100 })}
                />
            )}
            <SliderField
                label="Shake"
                min={0}
                max={100}
                unit="%"
                value={Math.round(move.shake * 100)}
                onChange={(v) => setMove({ shake: v / 100 })}
            />
        </PanelSection>
    );
}
