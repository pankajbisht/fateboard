import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { MACRO_NAME_MAX } from '@/store/slices/macro/savedMacros';
import Button from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import Input from '../../atoms/Input';
import { PanelSection } from '../../molecules/PanelSection';

/** Macros kept in this browser: name and save the steps above, load or remove a saved macro. */
export function SavedMacros() {
    const s = useStore(
        useShallow((st) => ({
            list: st.savedMacros,
            canSave: st.macroSteps.length > 0 && !st.macroRecording && !st.macroPlaying,
            playing: st.macroPlaying,
            save: st.saveMacro,
            load: st.loadMacro,
            remove: st.removeSavedMacro,
        })),
    );
    const [name, setName] = useState('');
    const save = () => {
        if (s.save(name)) setName('');
    };

    return (
        <PanelSection title={`My macros (${s.list.length})`}>
            <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    save();
                }}
            >
                <Input
                    aria-label="Macro name"
                    placeholder="Name these steps"
                    maxLength={MACRO_NAME_MAX}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-w-0 flex-1"
                />
                <Button size="sm" type="submit" disabled={!s.canSave || !name.trim()}>
                    Save
                </Button>
            </form>
            {s.list.length > 0 && (
                <ul className="flex flex-col gap-1" aria-label="Saved macros">
                    {s.list.map((m) => (
                        <li
                            key={m.id}
                            className="flex items-center gap-2 rounded-md bg-surface-muted px-2 py-1 text-sm text-ink"
                        >
                            <span className="flex-1 truncate" title={m.name}>
                                {m.name}
                            </span>
                            <span className="text-xs text-ink-muted">
                                {m.steps.length} {m.steps.length === 1 ? 'step' : 'steps'}
                            </span>
                            <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`Load ${m.name}`}
                                disabled={s.playing}
                                onClick={() => s.load(m.id)}
                            >
                                Load
                            </Button>
                            <IconButton
                                size="sm"
                                tone="danger"
                                aria-label={`Remove ${m.name}`}
                                title="Remove"
                                icon={<Icon name="trash" />}
                                onClick={() => s.remove(m.id)}
                            />
                        </li>
                    ))}
                </ul>
            )}
        </PanelSection>
    );
}
