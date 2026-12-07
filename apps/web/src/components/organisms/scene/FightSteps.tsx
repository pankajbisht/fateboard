import { useState } from 'react';
import type { ComboStep } from '@/scene/combat/choreo';
import { EXCHANGES } from '@/scene/combat/exchanges';
import { Button } from '../../atoms/Button';
import { Select } from '../../atoms/Select';

const BY: { value: ComboStep['by']; label: string }[] = [
    { value: 'a', label: 'First fighter attacks' },
    { value: 'b', label: 'Second fighter attacks' },
];
const nameOf = (id: string) => EXCHANGES.all.find((x) => x.id === id)?.name ?? id;

/** The steps of a fight combo: who attacks with which exchange, in order. */
export function FightSteps({
    steps,
    onChange,
}: {
    steps: ComboStep[];
    onChange: (steps: ComboStep[]) => void;
}) {
    const [by, setBy] = useState<ComboStep['by']>('a');
    const [exchange, setExchange] = useState<string>(EXCHANGES.all[0].id);
    return (
        <>
            <ol className="list-decimal pl-5 text-sm text-ink" aria-label="Your combo">
                {steps.map((s, i) => (
                    <li key={i}>
                        <div className="flex items-center justify-between gap-1">
                            <span>
                                {s.by === 'a' ? 'First' : 'Second'}: {nameOf(s.exchange)}
                            </span>
                            <Button
                                variant="secondary"
                                size="sm"
                                aria-label={`Remove step ${i + 1}`}
                                onClick={() => onChange(steps.filter((_, j) => j !== i))}
                            >
                                Remove
                            </Button>
                        </div>
                    </li>
                ))}
            </ol>
            <Select<ComboStep['by']>
                aria-label="Who attacks"
                value={by}
                onChange={setBy}
                options={BY}
            />
            <Select<string>
                aria-label="Exchange to add"
                value={exchange}
                onChange={setExchange}
                options={EXCHANGES.all.map((x) => ({ value: x.id, label: x.name }))}
            />
            <div className="grid grid-cols-2 gap-1">
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onChange([...steps, { by, exchange }])}
                >
                    Add step
                </Button>
                <Button
                    variant="secondary"
                    size="sm"
                    disabled={!steps.length}
                    onClick={() => onChange([])}
                >
                    Clear steps
                </Button>
            </div>
        </>
    );
}

export default FightSteps;
