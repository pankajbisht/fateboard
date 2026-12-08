import { useState } from 'react';
import { stepFits, stepOf, stepsSeconds, type ActingPlans } from '@/character/acting/sequence';
import { LONG_SECONDS, postureDef, type Acting } from '@/character/acting/types';
import type { SceneActor } from '@/scene/schema/types';
import { Button } from '../../atoms/Button';
import { Select } from '../../atoms/Select';
import { OrderedList } from '../../molecules/OrderedList';

/**
 * One list of actions per character (docs/COMBAT_PACK.md §10.5): pick a motion and its length above, add it to
 * somebody's list. Someone with no list does the motion picked above for the whole clip.
 */
export function SequenceEditor({
    people,
    acting,
    plans,
    onChange,
}: {
    people: Pick<SceneActor, 'id' | 'character'>[];
    acting: Acting;
    plans: ActingPlans;
    onChange: (p: ActingPlans) => void;
}) {
    const [chosen, setChosen] = useState('');
    const who = people.find((x) => x.id === chosen) ?? people[0];
    if (!who) return null;
    const steps = plans[who.id] ?? [];
    const next = stepOf(acting);
    const set = (list: typeof steps) => {
        const out = { ...plans, [who.id]: list };
        if (!list.length) delete out[who.id];
        onChange(out);
    };
    return (
        <div className="flex flex-col gap-1">
            <p className="text-xs text-ink-muted">
                One after another: pick a motion above, then add it. Without a list, the motion
                above runs the whole clip.
            </p>
            {people.length > 1 && (
                <Select<string>
                    aria-label="Whose sequence"
                    value={who.id}
                    onChange={setChosen}
                    options={people.map((x) => ({
                        value: x.id,
                        label: `${x.character.name} (${plans[x.id]?.length ?? 0} steps)`,
                    }))}
                />
            )}
            {steps.length > 0 && (
                <OrderedList
                    label="Sequence"
                    noun="action"
                    items={steps.map((s) => `${postureDef(s.posture).name}, ${s.seconds} s`)}
                    onChange={(order) => set(order.map((i) => steps[i]))}
                />
            )}
            <Button
                variant="secondary"
                size="sm"
                disabled={!stepFits(steps, next)}
                onClick={() => set([...steps, next])}
            >
                Add to {who.character.name}’s sequence
            </Button>
            {steps.length > 0 && (
                <p className="text-xs text-ink-muted">
                    {stepsSeconds(steps)} of {LONG_SECONDS} seconds used.
                </p>
            )}
        </div>
    );
}

export default SequenceEditor;
