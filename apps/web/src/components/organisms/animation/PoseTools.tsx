import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import type { CycleMode } from '@/animation/engine';
import { hasCurvedPath, positionKeys } from '@/animation/spatial';
import { Button } from '../../atoms/Button';
import { NumberField } from '../../atoms/NumberField';
import { SliderField } from '../../molecules/LabeledSlider';
import LabeledToggle from '../../molecules/LabeledToggle';
import { PanelSection } from '../../molecules/PanelSection';
import { SelectField } from '../../molecules/SelectField';
import { CYCLE_LABELS } from './animation.labels';
import { RigTools } from './RigTools';
import type { AnimSelection } from './useAnimationCanvas';

type CycleChoice = CycleMode | 'hold';
const CYCLE_OPTIONS = (Object.keys(CYCLE_LABELS) as CycleChoice[]).map((value) => ({
    value,
    label: CYCLE_LABELS[value],
}));

/** Blocking and key poses: stepped preview, key everything, breakdowns. */
function Blocking() {
    const { stepped, animated, time } = useStore(
        useShallow((s) => ({
            stepped: s.steppedPreview,
            animated: Object.keys(s.tracks).length,
            time: s.currentTime,
        })),
    );
    const a = useStore(
        useShallow((s) => ({
            setStepped: s.setSteppedPreview,
            keyAll: s.keyAllAnimated,
            breakdown: s.insertBreakdown,
        })),
    );
    const [bias, setBias] = useState(50);
    // the breakdown made here, at this time: moving the slider re-blends it
    const [liveAt, setLiveAt] = useState<number | null>(null);
    const live = liveAt !== null && Math.abs(liveAt - time) < 1;

    return (
        <PanelSection
            title="Pose to pose"
            description="Block the key poses first, then add breakdowns between them and smooth the timing last."
        >
            <LabeledToggle
                label="Stepped preview (T)"
                description="Each pose holds until the next key, as in blocking. The board only: exports keep the curves."
                checked={stepped}
                onChange={a.setStepped}
            />
            <Button
                variant="secondary"
                size="sm"
                icon="keyframe"
                disabled={!animated}
                onClick={() => a.keyAll()}
                title="Key the pose of every animated object at the playhead (Shift+K)"
            >
                Key all animated
            </Button>
            <SliderField
                label="Breakdown favours"
                min={0}
                max={100}
                step={5}
                format={(v) =>
                    v === 50 ? 'halfway' : v < 50 ? `${100 - v} % before` : `${v} % after`
                }
                defaultValue={50}
                value={bias}
                onChange={(v) => {
                    setBias(v);
                    if (live) a.breakdown(v / 100);
                }}
                hint="0 % = the pose before the playhead, 100 % = the pose after it."
            />
            <Button
                variant="secondary"
                size="sm"
                icon="node-smooth"
                disabled={!animated}
                onClick={() => {
                    if (a.breakdown(bias / 100)) setLiveAt(time);
                }}
                title="A breakdown key at the playhead between the keys around it (B). Selected objects, or all."
            >
                Add breakdown
            </Button>
        </PanelSection>
    );
}

/** Retime the selected keys, insert or remove frames at the playhead. */
function Timing() {
    const { fps, selected } = useStore(
        useShallow((s) => ({ fps: s.animFps, selected: s.selectedKeyframes.length })),
    );
    const a = useStore(
        useShallow((s) => ({
            retime: s.retimeSelectedKeys,
            insert: s.insertTime,
            remove: s.removeTime,
        })),
    );
    const [percent, setPercent] = useState(150);
    const [frames, setFrames] = useState(6);
    const ms = (frames * 1000) / fps;

    return (
        <PanelSection
            title="Timing"
            description="Spread or tighten keys around the playhead; make room for a new pose or close a gap."
        >
            <div className="flex items-center gap-2">
                <NumberField
                    aria-label="Retime by"
                    value={percent}
                    min={10}
                    max={1000}
                    step={10}
                    unit="%"
                    onCommit={setPercent}
                    className="w-24"
                />
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={!selected || percent === 100}
                    onClick={() => a.retime(percent / 100)}
                    title={
                        selected
                            ? 'Scale the selected keyframes around the playhead'
                            : 'Select keyframes first'
                    }
                >
                    Retime selected
                </Button>
            </div>
            <div className="flex items-center gap-2">
                <NumberField
                    aria-label="Frames"
                    value={frames}
                    min={1}
                    max={600}
                    step={1}
                    unit="fr"
                    onCommit={(v) => setFrames(Math.round(v))}
                    className="w-24"
                />
                <Button variant="secondary" size="sm" onClick={() => a.insert(ms)}>
                    Insert
                </Button>
                <Button variant="secondary" size="sm" onClick={() => a.remove(ms)}>
                    Remove
                </Button>
            </div>
        </PanelSection>
    );
}

/** What the selected objects do after their last key. */
function Cycles({ ids }: { ids: string[] }) {
    const tracks = useStore((s) => s.tracks);
    const setCycle = useStore((s) => s.setTrackCycle);
    const animated = ids.filter((id) => tracks[id]?.keyframes.length);
    const modes = new Set(animated.map((id) => tracks[id].cycle ?? 'hold'));
    const value = modes.size === 1 ? [...modes][0] : null;

    return (
        <PanelSection
            title="After the last key"
            description="Repeat the animation of the selected objects until the timeline ends."
        >
            <SelectField<CycleChoice>
                label="Repeat"
                options={CYCLE_OPTIONS}
                value={value}
                placeholder={animated.length ? 'Mixed' : 'Select an animated object'}
                disabled={!animated.length}
                onChange={(v) => {
                    for (const id of animated) setCycle(id, v === 'hold' ? null : v);
                }}
            />
        </PanelSection>
    );
}

/** Curved motion paths and orient-along-path for the selected objects (Curves slice). */
function PathSection({ ids }: { ids: string[] }) {
    const { tracks, shown } = useStore(
        useShallow((s) => ({ tracks: s.tracks, shown: s.motionPath })),
    );
    const a = useStore(
        useShallow((s) => ({
            smooth: s.smoothMotionPath,
            straight: s.straightenMotionPath,
            orient: s.setTrackOrient,
            show: s.setMotionPath,
        })),
    );
    const moving = ids.filter((id) => tracks[id] && positionKeys(tracks[id]).length > 1);
    const oriented = moving.length > 0 && moving.every((id) => tracks[id].orient);
    const curved = moving.some((id) => hasCurvedPath(tracks[id]));

    return (
        <PanelSection
            title="Motion path"
            description="Bend the path of the selected objects. With Motion path shown, drag its handles on the board (Alt: one side only)."
        >
            <div className="flex flex-wrap gap-2">
                <Button
                    variant="secondary"
                    size="sm"
                    icon="bezier-curve"
                    disabled={!moving.length}
                    onClick={() => {
                        moving.forEach(a.smooth);
                        if (!shown) a.show(true);
                    }}
                    title={
                        moving.length
                            ? 'A smooth curve through the position keys'
                            : 'Select an object that moves between two keys or more'
                    }
                >
                    Smooth path
                </Button>
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={!curved}
                    onClick={() => moving.forEach(a.straight)}
                >
                    Straight path
                </Button>
            </div>
            <LabeledToggle
                label="Orient along path"
                description="Turn the object to face where it travels, on top of its own rotation."
                checked={oriented}
                disabled={!moving.length}
                onChange={(on) => moving.forEach((id) => a.orient(id, on))}
            />
        </PanelSection>
    );
}

/** The dock's Pose pane (docs/COMPONENTS.md "Timeline dock"): pose-to-pose tools, then the rig and its poses. */
export function PoseTools({ selection }: { selection: AnimSelection }) {
    return (
        <div className="flex flex-col gap-4">
            <Blocking />
            <Timing />
            <PathSection ids={selection.ids} />
            <Cycles ids={selection.ids} />
            <RigTools selection={selection} />
        </div>
    );
}

export default PoseTools;
