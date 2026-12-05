import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { ONION_LIMITS, type OnionMode } from '@/store/slices/createTimelineSlice';
import { Swatch } from '../../atoms/Swatch';
import { SliderField } from '../../molecules/LabeledSlider';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PanelSection } from '../../molecules/PanelSection';
import { SegmentedControl } from '../../molecules/SegmentedControl';

/** Ghost colours to pick from (onion skin v2). */
const GHOST_COLORS = [
    ['#ef4444', 'Red'],
    ['#f97316', 'Orange'],
    ['#eab308', 'Yellow'],
    ['#16a34a', 'Green'],
    ['#0891b2', 'Teal'],
    ['#2563eb', 'Blue'],
    ['#7c3aed', 'Violet'],
    ['#d946ef', 'Pink'],
] as const;

function GhostColor({
    side,
    value,
    onChange,
}: {
    side: 'before' | 'after';
    value: string;
    onChange: (c: string) => void;
}) {
    const label = side === 'before' ? 'Before the playhead' : 'After the playhead';
    return (
        <div className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-[11px] text-ink-muted">{label}</span>
            <div
                role="group"
                aria-label={`Ghost colour ${label.toLowerCase()}`}
                className="flex flex-wrap gap-1"
            >
                {GHOST_COLORS.map(([c, name]) => (
                    <Swatch
                        key={c}
                        color={c}
                        label={name}
                        state={value === c ? 'active' : 'none'}
                        onClick={() => onChange(c)}
                    />
                ))}
            </div>
        </div>
    );
}

/**
 * What the board shows to help you animate: onion skin (the frames or keys around the playhead, in your
 * colours, filled or as outlines, while paused), the light table and motion paths. Board-only: never in exports.
 */
export function ViewSettings() {
    const { onion, motionPath, lightTable } = useStore(
        useShallow((s) => ({
            onion: s.onionSkin,
            motionPath: s.motionPath,
            lightTable: s.lightTable,
        })),
    );
    const setOnionSkin = useStore((s) => s.setOnionSkin);
    const setMotionPath = useStore((s) => s.setMotionPath);
    const setLightTable = useStore((s) => s.setLightTable);

    return (
        <>
            <PanelSection
                title="Onion skin"
                description="Faint copies of what comes before and after the playhead, while paused: moving objects and the drawings of frame-by-frame layers."
            >
                <LabeledToggle
                    label="Show onion skin"
                    checked={onion.on}
                    onChange={(on) => setOnionSkin({ on })}
                />
                <SegmentedControl<OnionMode>
                    aria-label="Ghosts at"
                    size="sm"
                    value={onion.mode}
                    onChange={(mode) => setOnionSkin({ mode })}
                    options={[
                        { value: 'frames', label: 'Every few frames' },
                        { value: 'keys', label: 'Keys and drawings' },
                    ]}
                />
                <SliderField
                    label="Ghosts each side"
                    min={ONION_LIMITS.count[0]}
                    max={ONION_LIMITS.count[1]}
                    step={1}
                    value={onion.count}
                    onChange={(count) => setOnionSkin({ count })}
                    disabled={!onion.on}
                />
                <SliderField
                    label="Frames apart"
                    min={ONION_LIMITS.step[0]}
                    max={ONION_LIMITS.step[1]}
                    step={1}
                    value={onion.step}
                    onChange={(step) => setOnionSkin({ step })}
                    disabled={!onion.on || onion.mode === 'keys'}
                />
                <SliderField
                    label="Opacity"
                    min={Math.round(ONION_LIMITS.opacity[0] * 100)}
                    max={Math.round(ONION_LIMITS.opacity[1] * 100)}
                    step={5}
                    unit="%"
                    value={Math.round(onion.opacity * 100)}
                    onChange={(v) => setOnionSkin({ opacity: v / 100 })}
                    disabled={!onion.on}
                />
                <LabeledToggle
                    label="Outlines only"
                    checked={onion.outline}
                    onChange={(outline) => setOnionSkin({ outline })}
                />
                <GhostColor
                    side="before"
                    value={onion.before}
                    onChange={(before) => setOnionSkin({ before })}
                />
                <GhostColor
                    side="after"
                    value={onion.after}
                    onChange={(after) => setOnionSkin({ after })}
                />
            </PanelSection>
            <PanelSection
                title="Light table"
                description="While you draw, every layer but the active one shows faded."
            >
                <LabeledToggle label="Light table" checked={lightTable} onChange={setLightTable} />
            </PanelSection>
            <PanelSection
                title="Motion path"
                description="Where animated objects travel: a dot per frame (closer dots = slower), a diamond per keyframe."
            >
                <LabeledToggle
                    label="Show motion paths"
                    checked={motionPath}
                    onChange={setMotionPath}
                />
            </PanelSection>
        </>
    );
}

export default ViewSettings;
