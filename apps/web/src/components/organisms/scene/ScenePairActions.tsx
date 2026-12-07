import { useContext, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { PAIR_ACTIONS } from '@/scene/acting/pairClip';
import type { CameraMoveId } from '@/scene/camera/moves';
import { pairRecipe } from '@/scene/clips/recipe';
import { Button } from '../../atoms/Button';
import { Select } from '../../atoms/Select';
import { PanelSection } from '../../molecules/PanelSection';
import { StudioPreview } from '../character/studioPreview';
import { CameraMoveSelect } from './CameraMoveSelect';

const LENGTHS = [3, 4, 6, 8].map((s) => ({ value: s, label: `${s} seconds` }));

/** Two characters doing something friendly (docs/COMBAT_PACK.md §10.4): pick it, preview it, place it. */
export function ScenePairActions() {
    const setPreview = useContext(StudioPreview);
    const scene = useStore((s) => s.studioScene);
    const a = useStore(
        useShallow((s) => ({
            place: s.placePairClip,
            closeStudio: s.closeCharacterStudio,
            openTimeline: s.setTimelineOpen,
            playTimeline: s.play,
        })),
    );
    const [action, setAction] = useState(PAIR_ACTIONS[1].id);
    const [seconds, setSeconds] = useState(4);
    const [camera, setCamera] = useState<CameraMoveId>();
    const [fighters, setFighters] = useState<[string, string]>(['', '']);
    const [previewing, setPreviewing] = useState(false);
    const [busy, setBusy] = useState(false);

    const actors = useMemo(() => scene?.actors ?? [], [scene]);
    const first = actors.find((x) => x.id === fighters[0]) ?? actors[0];
    const second =
        actors.find((x) => x.id === fighters[1] && x.id !== first?.id) ??
        actors.find((x) => x.id !== first?.id);
    const recipe = useMemo(
        () =>
            scene && first && second
                ? pairRecipe(scene, first.id, second.id, action, seconds, camera)
                : null,
        [scene, first, second, action, seconds, camera],
    );
    useEffect(() => {
        setPreview(previewing ? recipe : null);
    }, [previewing, recipe, setPreview]);
    useEffect(() => () => setPreview(null), [setPreview]);

    if (!first || !second) return null;
    const people = actors.map((x) => ({ value: x.id, label: x.character.name }));
    const place = async () => {
        setBusy(true);
        try {
            if (!(await a.place(first.id, second.id, action, seconds, camera))) return;
            a.closeStudio();
            a.openTimeline(true);
            a.playTimeline();
        } finally {
            setBusy(false);
        }
    };
    return (
        <PanelSection title="Together" description="Step in, meet and step back, or have a chat.">
            {actors.length > 2 && (
                <div className="grid grid-cols-2 gap-1">
                    <Select<string>
                        aria-label="First character"
                        value={first.id}
                        onChange={(id) => setFighters([id, second.id])}
                        options={people}
                    />
                    <Select<string>
                        aria-label="Second character"
                        value={second.id}
                        onChange={(id) => setFighters([first.id, id])}
                        options={people.filter((p) => p.value !== first.id)}
                    />
                </div>
            )}
            <Select<string>
                aria-label="What they do"
                value={action}
                onChange={setAction}
                options={PAIR_ACTIONS.map((x) => ({ value: x.id, label: x.name }))}
            />
            <Select<number>
                aria-label="Length"
                value={seconds}
                onChange={setSeconds}
                options={LENGTHS}
            />
            <CameraMoveSelect value={camera} onChange={setCamera} />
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
    );
}

export default ScenePairActions;
