import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import {
    SOLO_MOVES,
    SOLO_PRESETS,
    SOLO_SPEEDS,
    comboFits,
    comboSeconds,
    type SoloCombo,
    type SoloSpeed,
} from '@/character/acting/soloCombo';
import type { Stance } from '@/character/combat/types';
import { Button } from '../../atoms/Button';
import { Input } from '../../atoms/Input';
import { Select } from '../../atoms/Select';
import { SwitchField } from '../../molecules/LabeledToggle';

const MOVES = SOLO_MOVES.map((m) => ({ value: m.id, label: m.name, group: m.group }));
const NAMES = new Map(SOLO_MOVES.map((m) => [m.id, m.name]));
const STANCES: { value: Stance; label: string }[] = [
    { value: 'orthodox', label: 'Orthodox' },
    { value: 'southpaw', label: 'Southpaw' },
];
const SPEEDS = SOLO_SPEEDS.map((s) => ({ value: s.id as SoloSpeed, label: s.name }));

/**
 * Building a solo combo (docs/COMBAT_PACK.md §10.2): start from a preset or a saved combo, add any boxing, Muay
 * Thai or MMA move, set stance, speed and motion lines, and save it under a name.
 */
export function SoloComboEditor({
    value,
    onChange,
}: {
    value: SoloCombo;
    onChange: (c: SoloCombo) => void;
}) {
    const s = useStore(
        useShallow((st) => ({
            saved: st.soloCombos,
            load: st.loadSoloCombos,
            save: st.saveSoloCombo,
            remove: st.deleteSoloCombo,
            confirm: st.confirmDialog,
        })),
    );
    const [pick, setPick] = useState('');
    const [move, setMove] = useState(SOLO_MOVES[0].id);
    const [name, setName] = useState('');
    const load = s.load;
    useEffect(() => void load(), [load]);

    const mine = s.saved.find((c) => c.id === pick);
    const start = (id: string) => {
        setPick(id);
        const c = s.saved.find((x) => x.id === id) ?? SOLO_PRESETS.find((x) => x.id === id);
        if (c)
            onChange({ moves: [...c.moves], stance: c.stance, speed: c.speed, effects: c.effects });
    };
    const change = (o: Partial<SoloCombo>) => {
        onChange({ ...value, ...o });
        setPick('');
    };
    const fits = comboFits({ moves: [...value.moves, move], speed: value.speed });
    const saveNew = async () => {
        const id = crypto.randomUUID();
        const title = name.trim() || `My combo ${s.saved.length + 1}`;
        if (await s.save({ ...value, id, name: title })) {
            setName('');
            setPick(id);
        }
    };
    const removeMine = async () => {
        if (!mine) return;
        const ok = await s.confirm({
            title: `Delete "${mine.name}"?`,
            message: 'The combo is removed from your saved combos.',
            confirmLabel: 'Delete',
            tone: 'danger',
        });
        if (ok && (await s.remove(mine.id))) setPick('');
    };

    return (
        <div className="flex flex-col gap-1">
            <Select<string>
                aria-label="Start from"
                value={pick}
                onChange={start}
                options={[
                    { value: '', label: 'Start from a combo…' },
                    ...SOLO_PRESETS.map((c) => ({ value: c.id, label: c.name, group: 'Presets' })),
                    ...s.saved.map((c) => ({ value: c.id, label: c.name, group: 'Yours' })),
                ]}
            />
            <ol className="list-decimal pl-5 text-sm text-ink" aria-label="Moves in your combo">
                {value.moves.map((id, i) => (
                    <li key={i}>
                        <div className="flex items-center justify-between gap-1">
                            <span>{NAMES.get(id)}</span>
                            <Button
                                variant="secondary"
                                size="sm"
                                aria-label={`Remove move ${i + 1}`}
                                // a combo keeps at least one move
                                disabled={value.moves.length === 1}
                                onClick={() =>
                                    change({ moves: value.moves.filter((_, j) => j !== i) })
                                }
                            >
                                Remove
                            </Button>
                        </div>
                    </li>
                ))}
            </ol>
            <div className="grid grid-cols-[1fr_auto] gap-1">
                <Select<string>
                    aria-label="Move to add"
                    value={move}
                    onChange={setMove}
                    options={MOVES}
                />
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={!fits}
                    onClick={() => change({ moves: [...value.moves, move] })}
                >
                    Add move
                </Button>
            </div>
            <p className="text-xs text-ink-muted">
                {value.moves.length} moves, {comboSeconds(value)} seconds.
                {!fits && ' This clip is full: remove a move or pick a faster speed.'}
            </p>
            <div className="grid grid-cols-2 gap-1">
                <Select<Stance>
                    aria-label="Stance"
                    value={value.stance}
                    onChange={(stance) => change({ stance })}
                    options={STANCES}
                />
                <Select<SoloSpeed>
                    aria-label="Speed"
                    value={value.speed}
                    onChange={(speed) => change({ speed })}
                    options={SPEEDS}
                />
            </div>
            <SwitchField
                label="Motion lines on strikes"
                checked={value.effects}
                onChange={(effects) => change({ effects })}
            />
            <Input
                size="sm"
                aria-label="Combo name"
                placeholder="Name your combo"
                value={name}
                onChange={(e) => setName(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-1">
                <Button variant="secondary" size="sm" onClick={() => void saveNew()}>
                    Save combo
                </Button>
                {mine && (
                    <Button variant="secondary" size="sm" onClick={() => void removeMine()}>
                        Delete combo
                    </Button>
                )}
            </div>
        </div>
    );
}

export default SoloComboEditor;
