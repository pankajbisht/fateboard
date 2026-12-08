import { useContext, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { SOLO_SPEEDS, type SoloSpeed } from '@/character/acting/soloCombo';
import type { Stance } from '@/character/combat/types';
import type { CameraMoveId } from '@/scene/camera/moves';
import { comboRecipe } from '@/scene/clips/recipe';
import { COMBO_PRESETS, type FightCombo } from '@/scene/combat/choreo';
import type { FightIntro } from '@/scene/combat/intro';
import { Button } from '../../atoms/Button';
import { Input } from '../../atoms/Input';
import { Select } from '../../atoms/Select';
import { SwitchField } from '../../molecules/LabeledToggle';
import { PanelSection } from '../../molecules/PanelSection';
import { StudioPreview } from '../character/studioPreview';
import { CameraMoveSelect } from './CameraMoveSelect';
import { FightSteps } from './FightSteps';

const STANCES: { value: Stance; label: string }[] = [
    { value: 'orthodox', label: 'Orthodox' },
    { value: 'southpaw', label: 'Southpaw' },
];
const SPEEDS = SOLO_SPEEDS.map((s) => ({ value: s.id as SoloSpeed, label: s.name }));

type Draft = Pick<FightCombo, 'steps' | 'stanceA' | 'stanceB' | 'speed' | 'effects'>;
const draftOf = (c: FightCombo): Draft => ({
    steps: [...c.steps],
    stanceA: c.stanceA,
    stanceB: c.stanceB,
    speed: c.speed,
    effects: c.effects,
});

/**
 * Fight combos (docs/COMBAT_PACK.md §10.3), the Animate tab for two: start from a preset or a saved combo, change
 * its steps, stances, speed and effects, preview it in the stage, place it on the page and save it by name. The
 * same shape as a solo combo.
 */
export function SceneFightCombos() {
    const setPreview = useContext(StudioPreview);
    const scene = useStore((s) => s.studioScene);
    const saved = useStore((s) => s.fightCombos);
    const status = useStore((s) => s.fightComboStatus);
    const a = useStore(
        useShallow((s) => ({
            load: s.loadFightCombos,
            save: s.saveFightCombo,
            remove: s.deleteFightCombo,
            place: s.placeFightClip,
            confirm: s.confirmDialog,
            closeStudio: s.closeCharacterStudio,
            openTimeline: s.setTimelineOpen,
            playTimeline: s.play,
        })),
    );
    const [pick, setPick] = useState<string>(COMBO_PRESETS.all[0].id);
    const [draft, setDraft] = useState<Draft>(() => draftOf(COMBO_PRESETS.all[0]));
    const [name, setName] = useState('');
    const [fighters, setFighters] = useState<[string, string]>(['', '']);
    const [previewing, setPreviewing] = useState(false);
    const [others, setOthers] = useState<'' | 'cheer' | 'clap'>('');
    const [intro, setIntro] = useState<'' | FightIntro>('');
    const [camera, setCamera] = useState<CameraMoveId>();
    const extra = useMemo(
        () => ({ others: others || undefined, intro: intro || undefined, camera }),
        [others, intro, camera],
    );
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (status === 'idle') void a.load();
    }, [status, a]);

    const actors = useMemo(() => scene?.actors ?? [], [scene]);
    const first = actors.find((x) => x.id === fighters[0]) ?? actors[0];
    const second =
        actors.find((x) => x.id === fighters[1] && x.id !== first?.id) ??
        actors.find((x) => x.id !== first?.id);
    const mine = saved.find((c) => c.id === pick);
    const preset = mine ?? COMBO_PRESETS.all.find((c) => c.id === pick);
    const combo = useMemo<FightCombo | null>(
        () =>
            draft.steps.length
                ? {
                      id: preset?.id ?? 'combo',
                      name: preset?.name ?? 'My combo',
                      tags: [],
                      ...draft,
                  }
                : null,
        [draft, preset],
    );
    const pair = useMemo(
        () => (first && second ? ([first.id, second.id] as const) : undefined),
        [first, second],
    );
    const recipe = useMemo(
        () => (scene && combo && pair ? comboRecipe(scene, combo, pair, extra) : null),
        [scene, combo, pair, extra],
    );
    // the stage shows the preview while it is on; leaving puts the stage back
    useEffect(() => {
        setPreview(previewing ? recipe : null);
    }, [previewing, recipe, setPreview]);
    useEffect(() => () => setPreview(null), [setPreview]);

    if (!first || !second) return null;

    const start = (id: string) => {
        setPick(id);
        const c = saved.find((x) => x.id === id) ?? COMBO_PRESETS.all.find((x) => x.id === id);
        if (c) setDraft(draftOf(c));
    };
    const change = (o: Partial<Draft>) => {
        setDraft({ ...draft, ...o });
        setPick('');
    };
    const place = async () => {
        if (!combo) return;
        setBusy(true);
        try {
            // placed: the studio closes and the clip plays on the timeline under the board
            if (!(await a.place(combo, pair, extra))) return;
            a.closeStudio();
            a.openTimeline(true);
            a.playTimeline();
        } finally {
            setBusy(false);
        }
    };
    const saveNew = async () => {
        if (!combo) return;
        const id = `combo-${Date.now().toString(36)}`;
        if (await a.save({ ...combo, id, name: name.trim() || 'My combo' })) {
            setName('');
            setPick(id);
        }
    };
    const removeMine = async () => {
        if (!mine) return;
        const ok = await a.confirm({
            title: `Delete "${mine.name}"?`,
            message: 'The combo is removed from your saved combos.',
            confirmLabel: 'Delete',
            tone: 'danger',
        });
        if (ok && (await a.remove(mine.id))) setPick('');
    };
    const people = actors.map((x) => ({ value: x.id, label: x.character.name }));

    return (
        <PanelSection
            title="Fight combos"
            description="A sequence of exchanges. Preview it here, then place it on the page as a clip."
        >
            {actors.length > 2 && (
                <div className="grid grid-cols-2 gap-1">
                    <Select<string>
                        aria-label="First fighter"
                        value={first.id}
                        onChange={(id) => setFighters([id, second.id])}
                        options={people}
                    />
                    <Select<string>
                        aria-label="Second fighter"
                        value={second.id}
                        onChange={(id) => setFighters([first.id, id])}
                        options={people.filter((p) => p.value !== first.id)}
                    />
                </div>
            )}
            <Select<string>
                aria-label="Combo"
                value={pick}
                onChange={start}
                options={[
                    ...(pick ? [] : [{ value: '', label: 'Your changes (not saved)' }]),
                    ...COMBO_PRESETS.all.map((c) => ({ value: c.id, label: c.name })),
                    ...saved.map((c) => ({ value: c.id, label: `${c.name} (yours)` })),
                ]}
            />
            <FightSteps steps={draft.steps} onChange={(steps) => change({ steps })} />
            <div className="grid grid-cols-2 gap-1">
                <Select<Stance>
                    aria-label="First fighter stance"
                    value={draft.stanceA}
                    onChange={(stanceA) => change({ stanceA })}
                    options={STANCES}
                />
                <Select<Stance>
                    aria-label="Second fighter stance"
                    value={draft.stanceB}
                    onChange={(stanceB) => change({ stanceB })}
                    options={STANCES}
                />
            </div>
            <Select<SoloSpeed>
                aria-label="Speed"
                value={draft.speed ?? 'normal'}
                onChange={(speed) => change({ speed })}
                options={SPEEDS}
            />
            <CameraMoveSelect value={camera} onChange={setCamera} hits />
            <Select<'' | FightIntro>
                aria-label="Before the fight"
                value={intro}
                onChange={setIntro}
                options={[
                    { value: '', label: 'Start fighting at once' },
                    { value: 'walk', label: 'Walk in first' },
                    { value: 'bow', label: 'Bow first' },
                    { value: 'walk-bow', label: 'Walk in, then bow' },
                ]}
            />
            {actors.length > 2 && (
                <Select<'' | 'cheer' | 'clap'>
                    aria-label="Everyone else"
                    value={others}
                    onChange={setOthers}
                    options={[
                        { value: '', label: 'Others stand still' },
                        { value: 'cheer', label: 'Others cheer' },
                        { value: 'clap', label: 'Others clap' },
                    ]}
                />
            )}
            <SwitchField
                label="Impact effects in the clip"
                checked={draft.effects !== false}
                onChange={(effects) => change({ effects })}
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
                    disabled={busy || !recipe}
                    onClick={() => void place()}
                >
                    {busy ? 'Placing…' : 'Place animation'}
                </Button>
            </div>
            <Input
                size="sm"
                aria-label="Combo name"
                placeholder="Name your combo"
                value={name}
                onChange={(e) => setName(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-1">
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={!combo}
                    onClick={() => void saveNew()}
                >
                    Save combo
                </Button>
                {mine && (
                    <Button variant="secondary" size="sm" onClick={() => void removeMine()}>
                        Delete combo
                    </Button>
                )}
            </div>
        </PanelSection>
    );
}

export default SceneFightCombos;
