import clsx from 'clsx';
import { useContext, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import type { EasingName } from '@/animation/types';
import { POSE_EASINGS, neighbours, type PoseKeyKind } from '@/character/rig/poseTrack';
import { keysRecipe } from '@/scene/clips/recipe';
import { Button } from '../../atoms/Button';
import { FOCUS_RING } from '../../atoms/control.styles';
import { Select } from '../../atoms/Select';
import { SliderField } from '../../molecules/LabeledSlider';
import { SwitchField } from '../../molecules/LabeledToggle';
import { PanelSection } from '../../molecules/PanelSection';
import { StudioPreview } from './studioPreview';

const LENGTHS = [1, 2, 3, 4, 6, 8, 10].map((s) => ({ value: s, label: `${s} seconds` }));
const KINDS: { value: PoseKeyKind; label: string }[] = [
    { value: 'key', label: 'Key pose' },
    { value: 'breakdown', label: 'Breakdown' },
    { value: 'inbetween', label: 'In-between' },
];
const EASING_LABELS: Partial<Record<EasingName, string>> = {
    auto: 'Smooth',
    linear: 'Even',
    easeInCubic: 'Ease in',
    easeOutCubic: 'Ease out',
    easeInOutCubic: 'Ease in and out',
    hold: 'Hold until the next key',
};
const EASINGS = POSE_EASINGS.map((e) => ({ value: e, label: EASING_LABELS[e] ?? e }));
const secs = (t: number) => `${Number(t.toFixed(2))} s`;
const SAME = 0.005;

/**
 * Pose keys (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"), the Animate tab's Keys mode in
 * Character mode: pose the character (Poses tab), key the pose at the playhead, add breakdowns between keys, pick
 * how each key moves on to the next, preview smooth or stepped (blocking), and place the clip on the page.
 */
export function StudioPoseKeys() {
    const setPreview = useContext(StudioPreview);
    const s = useStore(
        useShallow((st) => ({
            character: st.studioCharacter,
            camera: st.studioCamera,
            track: st.poseTrack,
            time: st.poseKeyTime,
        })),
    );
    const a = useStore(
        useShallow((st) => ({
            setTime: st.setPoseKeyTime,
            key: st.keyStudioPose,
            breakdown: st.keyPoseBreakdown,
            remove: st.removePoseKey,
            setEasing: st.setPoseKeyEasing,
            setKind: st.setPoseKeyKind,
            setSeconds: st.setPoseTrackSeconds,
            clear: st.clearPoseTrack,
            goTo: st.goToPoseKey,
            place: st.placeCharacterKeysClip,
            closeStudio: st.closeCharacterStudio,
            openTimeline: st.setTimelineOpen,
            playTimeline: st.play,
        })),
    );
    const [bias, setBias] = useState(50);
    const [stepped, setStepped] = useState(false);
    const [previewing, setPreviewing] = useState(false);
    const [busy, setBusy] = useState(false);

    const { keys, seconds } = s.track;
    const recipe = useMemo(
        () =>
            s.character && keys.length > 1
                ? keysRecipe(s.character, s.camera, s.track, stepped)
                : null,
        [s.character, s.camera, s.track, keys.length, stepped],
    );
    // the stage shows the preview while it is on; leaving the tab puts the stage back
    useEffect(() => {
        setPreview(previewing ? recipe : null);
    }, [previewing, recipe, setPreview]);
    useEffect(() => () => setPreview(null), [setPreview]);

    const here = keys.find((k) => Math.abs(k.t - s.time) < SAME);
    const around = neighbours(s.track, s.time);
    const between = !!(around.before && around.after);
    const place = async () => {
        setBusy(true);
        try {
            if (!(await a.place(s.track))) return;
            a.closeStudio();
            a.openTimeline(true);
            a.playTimeline();
        } finally {
            setBusy(false);
        }
    };
    return (
        <PanelSection
            title="Pose keys"
            description="Pose the character in the Poses tab, then key the pose at a time. The drawings between two keys are blended from them."
        >
            <Select<number>
                aria-label="Length"
                value={seconds}
                onChange={a.setSeconds}
                options={LENGTHS}
            />
            <SliderField
                label="Time"
                min={0}
                max={seconds}
                step={0.05}
                unit="s"
                format={(v) => v.toFixed(2)}
                value={s.time}
                onChange={a.setTime}
            />
            <div
                role="group"
                aria-label="Keys"
                className="h-8 rounded-md border border-line bg-surface-strong px-2"
            >
                <div className="relative h-full">
                    <span
                        aria-hidden
                        className="absolute inset-y-0 w-px bg-primary-500"
                        style={{ left: `${(s.time / seconds) * 100}%` }}
                    />
                    {keys.map((k) => (
                        <button
                            key={k.id}
                            type="button"
                            aria-label={`${KINDS.find((x) => x.value === k.kind)?.label} at ${secs(k.t)}`}
                            aria-pressed={k === here}
                            onClick={() => a.goTo(k.id)}
                            className={clsx(
                                'absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-primary-700',
                                k.kind === 'key' ? 'bg-primary-500' : 'bg-surface',
                                k.kind === 'inbetween' && 'size-2',
                                k === here && 'ring-2 ring-primary-300',
                                FOCUS_RING,
                            )}
                            style={{ left: `${(k.t / seconds) * 100}%` }}
                        />
                    ))}
                </div>
            </div>
            <div className="grid grid-cols-2 gap-1">
                <Button size="sm" variant="primary" disabled={!s.character} onClick={() => a.key()}>
                    {here ? 'Key again' : 'Key pose'}
                </Button>
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={!here}
                    onClick={() => here && a.remove(here.id)}
                >
                    Delete key
                </Button>
            </div>
            {here && (
                <div className="grid grid-cols-2 gap-1">
                    <Select<PoseKeyKind>
                        aria-label="Key type"
                        value={here.kind}
                        onChange={(kind) => a.setKind(here.id, kind)}
                        options={KINDS}
                    />
                    <Select<EasingName>
                        aria-label="Move to the next key"
                        value={here.easing}
                        onChange={(e) => a.setEasing(here.id, e)}
                        options={EASINGS}
                    />
                </div>
            )}
            <SliderField
                label="Breakdown"
                hint="Between the keys around the playhead: 0% = the one before"
                min={0}
                max={100}
                step={1}
                unit="%"
                value={bias}
                onChange={setBias}
                disabled={!between}
            />
            <Button size="sm" disabled={!between} onClick={() => a.breakdown(bias / 100)}>
                Add breakdown
            </Button>
            <SwitchField
                label="Stepped preview"
                hint="Blocking: each key holds until the next one"
                checked={stepped}
                onChange={setStepped}
            />
            <div className="grid grid-cols-2 gap-1">
                <Button
                    size="sm"
                    aria-pressed={previewing}
                    disabled={!recipe}
                    onClick={() => setPreviewing(!previewing)}
                >
                    {previewing ? 'Stop preview' : 'Preview'}
                </Button>
                <Button
                    variant="primary"
                    size="sm"
                    disabled={busy || keys.length < 2}
                    onClick={() => void place()}
                >
                    {busy ? 'Placing…' : 'Place animation'}
                </Button>
            </div>
            {keys.length > 0 && (
                <Button size="sm" variant="ghost" onClick={a.clear}>
                    Clear all keys
                </Button>
            )}
        </PanelSection>
    );
}

export default StudioPoseKeys;
