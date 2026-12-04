import { useEffect, useState } from 'react';
import { useStore } from '@store';
import type { ComponentDef } from '@/lib/components/componentModel';
import Button from '../../atoms/Button';
import { FOCUS_RING } from '../../atoms/control.styles';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import Input from '../../atoms/Input';
import { PanelSection } from '../../molecules/PanelSection';
import { AutoLayoutSection } from './AutoLayoutSection';

const PREVIEW = 96; // px, twice the size on screen

/** A picture of the component, drawn again when it changes. */
function usePreview(json: ComponentDef['json']) {
    const [url, setUrl] = useState('');
    useEffect(() => {
        let gone = false;
        void (async () => {
            try {
                const { buildObject } = await import('@/lib/components/buildInstance');
                const o = await buildObject(json);
                if (!o || gone) return;
                const box = o.getBoundingRect();
                const multiplier = PREVIEW / Math.max(1, box.width, box.height);
                const next = o.toDataURL({ multiplier });
                o.dispose();
                if (!gone) setUrl(next);
            } catch (err) {
                console.error('[components] no preview:', err);
            }
        })();
        return () => {
            gone = true;
        };
    }, [json]);
    return url;
}

function ComponentRow({ def }: { def: ComponentDef }) {
    const insert = useStore((s) => s.insertComponent);
    const rename = useStore((s) => s.renameComponent);
    const remove = useStore((s) => s.removeComponent);
    const [draft, setDraft] = useState<string | null>(null);
    const preview = usePreview(def.json);
    const commit = () => {
        if (draft !== null) rename(def.id, draft);
        setDraft(null);
    };
    return (
        <li className="flex items-center gap-1 rounded-md bg-surface-muted px-1.5 py-1">
            {draft === null ? (
                <button
                    type="button"
                    title={`Add a copy of ${def.name} to the page`}
                    aria-label={`Add ${def.name}`}
                    onClick={() => void insert(def.id)}
                    className={`flex min-w-0 flex-1 items-center gap-2 rounded-sm px-1 py-0.5 text-left text-sm text-ink hover:bg-surface-strong ${FOCUS_RING}`}
                >
                    <span className="grid size-12 shrink-0 place-items-center rounded bg-surface">
                        {preview && (
                            <img
                                src={preview}
                                alt=""
                                className="max-h-11 max-w-11 object-contain"
                            />
                        )}
                    </span>
                    <span className="truncate">{def.name}</span>
                </button>
            ) : (
                <Input
                    autoFocus
                    aria-label={`New name for ${def.name}`}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') commit();
                        if (e.key === 'Escape') setDraft(null);
                    }}
                />
            )}
            <IconButton
                size="sm"
                aria-label={`Rename ${def.name}`}
                title="Rename"
                icon={<Icon name="pencil-line" />}
                onClick={() => setDraft(def.name)}
            />
            <IconButton
                size="sm"
                tone="danger"
                aria-label={`Remove ${def.name}`}
                title="Remove"
                icon={<Icon name="trash" />}
                onClick={() => remove(def.id)}
            />
        </li>
    );
}

/** Right dock "Components": the project's reusable objects, what to do with a selected copy, auto layout. */
export function ComponentsPanel() {
    const defs = useStore((s) => s.componentDefs);
    const create = useStore((s) => s.createComponent);
    const update = useStore((s) => s.updateComponent);
    const reset = useStore((s) => s.resetInstances);
    const detach = useStore((s) => s.detachInstances);
    const showToast = useStore((s) => s.showToast);
    const run = async (action: () => unknown, failed: string) => {
        if (!(await action())) showToast({ message: failed });
    };
    const copy = 'Select a copy of a component first.';

    return (
        <>
            <PanelSection
                title="Components"
                description="Click one to add a copy. Change a copy as you like: texts, colors and pictures of its own stay when the component changes."
                actions={
                    <Button
                        size="sm"
                        icon="plus"
                        onClick={() =>
                            void run(() => create(), 'Select an object or a group first.')
                        }
                    >
                        From selection
                    </Button>
                }
            >
                {defs.length > 0 && (
                    <ul className="flex flex-col gap-1" aria-label="Components">
                        {defs.map((d) => (
                            <ComponentRow key={d.id} def={d} />
                        ))}
                    </ul>
                )}
            </PanelSection>
            {defs.length > 0 && (
                <PanelSection title="Selected copy">
                    <div className="flex flex-wrap gap-2">
                        <Button
                            size="sm"
                            variant="secondary"
                            title="Make the component look like this copy; all others follow"
                            onClick={() =>
                                void run(update, 'Select one copy, outside of any group, first.')
                            }
                        >
                            Update component
                        </Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            title="Take back what was changed on this copy"
                            onClick={() => void run(reset, copy)}
                        >
                            Reset copy
                        </Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            title="Make it a plain object again"
                            onClick={() => void run(detach, copy)}
                        >
                            Detach
                        </Button>
                    </div>
                </PanelSection>
            )}
            <AutoLayoutSection />
        </>
    );
}
