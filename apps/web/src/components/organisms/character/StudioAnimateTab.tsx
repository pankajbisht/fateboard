import { useContext, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import {
    DEFAULT_ACTING,
    EYES,
    HAIRS,
    MOUTHS,
    POSTURES,
    TRAVELS,
    postureDef,
    type Acting,
    type EyesId,
    type HairId,
    type MouthId,
    type PostureId,
} from '@/character/acting/types';
import type { ActingPlans } from '@/character/acting/sequence';
import type { CameraMoveId } from '@/scene/camera/moves';
import { SOLO_PRESETS, comboSeconds } from '@/character/acting/soloCombo';
import { actingRecipe, characterRecipe } from '@/scene/clips/recipe';
import { Button } from '../../atoms/Button';
import { Select } from '../../atoms/Select';
import { SwitchField } from '../../molecules/LabeledToggle';
import { PanelSection } from '../../molecules/PanelSection';
import { SegmentedControl } from '../../molecules/SegmentedControl';
import { SequenceEditor } from './SequenceEditor';
import { SoloComboEditor } from './SoloComboEditor';
import { StudioPoseKeys } from './StudioPoseKeys';
import { StudioPreview } from './studioPreview';
import { CameraMoveSelect } from '../scene/CameraMoveSelect';
import { SceneTwo } from '../scene/SceneTwo';

const LENGTHS = [2, 3, 4, 6, 8].map((s) => ({ value: s, label: `${s} seconds` }));
const options = <T extends string>(list: readonly { id: T; name: string }[]) =>
    list.map((x) => ({ value: x.id, label: x.name }));
/** the body motions under their headings (Idle, Move, Talk, Gesture, Feeling, Fight) */
const BODY = POSTURES.map((x) => ({ value: x.id, label: x.name, group: x.group }));

/**
 * The studio's Animate tab (docs/COMBAT_PACK.md §10), in Character mode (the character on its own) and Scene mode
 * (one actor or everyone): what the body, eyes, mouth and hair do. Preview plays it in the stage (never by itself);
 * the frames are drawn in the background a frame at a time, so the studio stays responsive, and placing a previewed
 * clip reuses them. Place on page puts it on the board as a clip on the timeline and plays it there. In Character
 * mode, Pose keys switches to keying the character's own poses instead (`StudioPoseKeys`, pro animation phase 5).
 */
export function StudioAnimateTab({ mode }: { mode: 'character' | 'scene' }) {
    const setPreview = useContext(StudioPreview);
    const s = useStore(
        useShallow((st) => ({
            character: st.studioCharacter,
            camera: st.studioCamera,
            scene: st.studioScene,
            selected: st.sceneSelectedActor,
        })),
    );
    const a = useStore(
        useShallow((st) => ({
            placeActing: st.placeActingClip,
            placeCharacter: st.placeCharacterClip,
            closeStudio: st.closeCharacterStudio,
            openTimeline: st.setTimelineOpen,
            playTimeline: st.play,
        })),
    );
    const [who, setWho] = useState<'one' | 'two' | 'group'>('one');
    const [acting, setActing] = useState<Acting>(DEFAULT_ACTING);
    const [previewing, setPreviewing] = useState(false);
    const [plans, setPlans] = useState<ActingPlans>({});
    const [camera, setCamera] = useState<CameraMoveId>();
    const [busy, setBusy] = useState(false);
    // back from posing in the Poses tab: keys already keyed open in Pose keys
    const [how, setHow] = useState<'motions' | 'keys'>(() =>
        mode === 'character' && useStore.getState().poseTrack.keys.length ? 'keys' : 'motions',
    );

    const actors = useMemo(
        () => (mode === 'scene' ? (s.scene?.actors ?? []) : []),
        [mode, s.scene],
    );
    const me = actors.find((x) => x.id === s.selected) ?? actors[0];
    const ids = useMemo(
        () => (who === 'group' ? actors.map((x) => x.id) : me ? [me.id] : []),
        [who, actors, me],
    );
    const several = ids.length > 1;
    // taking turns needs someone to take turns with
    const final = useMemo(
        () => ({ ...acting, mouth: acting.mouth === 'turns' && !several ? 'talk' : acting.mouth }),
        [acting, several],
    ) as Acting;
    // the sequences of the people this clip moves
    const mine = useMemo(
        () => Object.fromEntries(Object.entries(plans).filter(([id]) => ids.includes(id))),
        [plans, ids],
    );
    const recipe = useMemo(() => {
        if (mode === 'character')
            return s.character
                ? characterRecipe(s.character, s.camera, final, plans[s.character.id])
                : null;
        return s.scene && ids.length ? actingRecipe(s.scene, ids, final, mine, camera) : null;
    }, [mode, s.character, s.camera, s.scene, ids, final, mine, plans, camera]);

    // the stage shows the preview while it is on; leaving the tab puts the stage back
    // (Pose keys drives the stage itself)
    useEffect(() => {
        // for two, the fight panel drives the stage
        if (how === 'motions' && who !== 'two') setPreview(previewing ? recipe : null);
    }, [how, who, previewing, recipe, setPreview]);
    useEffect(() => () => setPreview(null), [setPreview]);

    if (mode === 'scene' && !me)
        return (
            <PanelSection title="Animate">
                <p className="text-sm text-ink-muted">Add a character in the Cast tab first.</p>
            </PanelSection>
        );
    const modes = mode === 'character' && (
        <div className="mb-2">
            <SegmentedControl<'motions' | 'keys'>
                aria-label="How it moves"
                value={how}
                onChange={(v) => {
                    setPreviewing(false);
                    setHow(v);
                }}
                options={[
                    { value: 'motions', label: 'Motions' },
                    { value: 'keys', label: 'Pose keys' },
                ]}
            />
        </div>
    );
    if (how === 'keys' && mode === 'character')
        return (
            <>
                {modes}
                <StudioPoseKeys />
            </>
        );
    const whoControl = mode === 'scene' && (
        <div className="mb-2 flex flex-col gap-1">
            <SegmentedControl<'one' | 'two' | 'group'>
                aria-label="Who moves"
                value={who}
                onChange={(v) => {
                    setPreviewing(false);
                    setPreview(null);
                    setWho(v);
                }}
                options={[
                    { value: 'one', label: 'One' },
                    { value: 'two', label: 'Two' },
                    { value: 'group', label: 'Group' },
                ]}
            />
            <p className="text-xs text-ink-muted">
                {who !== 'one' && actors.length < 2
                    ? 'Add a second character in the Cast tab first.'
                    : who === 'one'
                      ? `${me?.character.name ?? ''} moves. Click another character in the picture to choose it.`
                      : who === 'two'
                        ? 'Two characters, together or against each other.'
                        : `Everyone (${actors.length}) does this, each with their own timing.`}
            </p>
        </div>
    );
    if (whoControl && who === 'two')
        return (
            <>
                {whoControl}
                <SceneTwo />
            </>
        );
    const change = (o: Partial<Acting>) => setActing({ ...acting, ...o });
    // a motion that goes with a mouth (talking with the hands, laughing, crying) sets it; it can be changed after
    const changeBody = (posture: PostureId) => {
        const mouth = postureDef(posture).mouth;
        const combo = posture === 'combo' ? (acting.combo ?? SOLO_PRESETS[0]) : acting.combo;
        const seconds = LENGTHS.some((l) => l.value === acting.seconds) ? acting.seconds : 4;
        change({ posture, combo, seconds, ...(mouth ? { mouth } : {}) });
    };
    const place = async () => {
        setBusy(true);
        try {
            const ok =
                mode === 'character'
                    ? await a.placeCharacter(final, s.character ? plans[s.character.id] : undefined)
                    : await a.placeActing(ids, final, mine, camera);
            if (!ok) return;
            a.closeStudio();
            a.openTimeline(true);
            a.playTimeline();
        } finally {
            setBusy(false);
        }
    };
    return (
        <>
            {modes}
            {whoControl}
            <PanelSection
                title="Animate"
                description="Walking, running, talking with the hands, gestures, feelings and fighting moves, with blinking, talking and hair in the wind. Preview it here, then place it on the page as a clip on the timeline."
            >
                <Select<PostureId>
                    aria-label="Body"
                    value={acting.posture}
                    onChange={changeBody}
                    options={BODY}
                />
                {mode === 'scene' && TRAVELS.has(acting.posture) && (
                    <SwitchField
                        label="Move across the scene"
                        hint="The way each one faces; off: on the spot"
                        checked={acting.across !== false}
                        onChange={(on) => change({ across: on })}
                    />
                )}
                {acting.posture === 'combo' && acting.combo && (
                    <SoloComboEditor
                        value={acting.combo}
                        onChange={(combo) => change({ combo, seconds: comboSeconds(combo) })}
                    />
                )}
                <div className="grid grid-cols-2 gap-1">
                    <Select<EyesId>
                        aria-label="Eyes"
                        value={acting.eyes}
                        onChange={(eyes) => change({ eyes })}
                        options={options(EYES)}
                    />
                    <Select<MouthId>
                        aria-label="Mouth"
                        value={final.mouth}
                        onChange={(m) => change({ mouth: m })}
                        options={options(MOUTHS.filter((x) => several || x.id !== 'turns'))}
                    />
                    <Select<HairId>
                        aria-label="Hair"
                        value={acting.hair}
                        onChange={(hair) => change({ hair })}
                        options={options(HAIRS)}
                    />
                    {/* a combo's length comes from its moves */}
                    {acting.posture !== 'combo' && (
                        <Select<number>
                            aria-label="Length"
                            value={acting.seconds}
                            onChange={(seconds) => change({ seconds })}
                            options={LENGTHS}
                        />
                    )}
                </div>
                {mode === 'scene' && <CameraMoveSelect value={camera} onChange={setCamera} />}
                {(mode === 'scene' || s.character) && (
                    <SequenceEditor
                        people={
                            mode === 'scene'
                                ? actors.filter((x) => ids.includes(x.id))
                                : [{ id: s.character!.id, character: s.character! }]
                        }
                        acting={final}
                        plans={plans}
                        onChange={setPlans}
                    />
                )}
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
                        disabled={busy || !recipe}
                        onClick={() => void place()}
                    >
                        {busy ? 'Placing…' : 'Place animation'}
                    </Button>
                </div>
            </PanelSection>
        </>
    );
}

export default StudioAnimateTab;
