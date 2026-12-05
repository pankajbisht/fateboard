import type { CurveSpec, NumProp } from '@/animation/engine';
import { Button } from '../../atoms/Button';
import { SegmentedControl } from '../../molecules/SegmentedControl';
import { PROP_LABELS } from './animation.labels';

const CURVE_BUTTONS: { label: string; curve: CurveSpec | null; title: string }[] = [
    { label: 'Auto', curve: { easing: 'auto' }, title: 'Smooth through the keys, no overshoot' },
    { label: 'Linear', curve: { easing: 'linear' }, title: 'Constant speed' },
    {
        label: 'Ease',
        curve: { easing: 'easeInOutCubic' },
        title: 'Ease in and out (drag the handles)',
    },
    { label: 'Hold', curve: { easing: 'hold' }, title: 'Jump at the next key' },
    { label: 'Key', curve: null, title: "Back to the keyframe's own easing" },
];

/**
 * The Graph view's bar: which prop is drawn, and the curve after the selected key for that prop only
 * (Auto / Linear / Ease / Hold, or back to the keyframe's own easing). `onCurve` is unset without such a key.
 */
export function GraphToolbar({
    props,
    prop,
    onProp,
    label,
    onCurve,
}: {
    props: NumProp[];
    prop: NumProp;
    onProp: (p: NumProp) => void;
    label: string;
    onCurve?: (curve: CurveSpec | null) => void;
}) {
    return (
        <div className="flex shrink-0 flex-wrap items-center gap-2 px-2 py-1">
            <SegmentedControl<NumProp>
                aria-label="Graph property"
                size="sm"
                block={false}
                value={prop}
                onChange={onProp}
                options={props.map((p) => ({ value: p, label: PROP_LABELS[p] }))}
            />
            <span className="text-[11px] text-ink-muted">{label}</span>
            <div
                role="group"
                aria-label="Curve after the selected key"
                className="ml-auto flex gap-1"
            >
                {CURVE_BUTTONS.map((c) => (
                    <Button
                        key={c.label}
                        variant="ghost"
                        size="sm"
                        disabled={!onCurve}
                        title={onCurve ? c.title : 'Select a key that has a key after it'}
                        onClick={() => onCurve?.(c.curve)}
                    >
                        {c.label}
                    </Button>
                ))}
            </div>
        </div>
    );
}

export default GraphToolbar;
