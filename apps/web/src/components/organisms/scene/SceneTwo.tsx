import { useState } from 'react';
import { SegmentedControl } from '../../molecules/SegmentedControl';
import { SceneFight } from './SceneFight';
import { SceneFightCombos } from './SceneFightCombos';
import { SceneFightFx } from './SceneFightFx';
import { ScenePairActions } from './ScenePairActions';

/** The Animate tab for two characters (docs/COMBAT_PACK.md §10.3): fighting, or something friendly. */
export function SceneTwo() {
    const [kind, setKind] = useState<'fight' | 'friendly'>('fight');
    return (
        <>
            <div className="mb-2">
                <SegmentedControl<'fight' | 'friendly'>
                    aria-label="What two do"
                    value={kind}
                    onChange={setKind}
                    options={[
                        { value: 'fight', label: 'Fight' },
                        { value: 'friendly', label: 'Friendly' },
                    ]}
                />
            </div>
            {kind === 'friendly' ? (
                <ScenePairActions />
            ) : (
                <>
                    <SceneFightCombos />
                    <SceneFight />
                    <SceneFightFx />
                </>
            )}
        </>
    );
}

export default SceneTwo;
