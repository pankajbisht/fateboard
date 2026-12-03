import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import Button from '../../../atoms/Button';
import { Icon } from '../../../atoms/Icon';
import { PanelSection } from '../../../molecules/PanelSection';
import { LibraryCard } from '../../library/LibraryCard';

/** "My templates" above the gallery: save the open page, start a new page from a saved one. */
export function MyTemplates() {
    const s = useStore(
        useShallow((st) => ({
            list: st.pageTemplates,
            status: st.pageTemplatesStatus,
            load: st.loadPageTemplates,
            save: st.savePageTemplate,
            add: st.addPageFromTemplate,
            rename: st.renamePageTemplate,
            remove: st.removePageTemplate,
        })),
    );
    const [saving, setSaving] = useState(false);
    const { status, load } = s;
    useEffect(() => {
        if (status === 'idle') void load();
    }, [status, load]);

    const savePage = async () => {
        setSaving(true);
        await s.save();
        setSaving(false);
    };

    return (
        <PanelSection
            title="My templates"
            className="shrink-0 border-b border-line px-4 pb-3 pt-4"
            collapsible
            actions={
                <Button size="sm" icon="plus" disabled={saving} onClick={() => void savePage()}>
                    Save this page
                </Button>
            }
        >
            {status === 'error' && (
                <p role="alert" className="text-caption text-danger">
                    Your templates could not be read.{' '}
                    <button type="button" className="underline" onClick={() => void load()}>
                        Try again
                    </button>
                </p>
            )}
            {status === 'ready' && s.list.length === 0 && (
                <p className="text-caption text-ink-muted">
                    Save a page to start from it again. It is kept in this browser.
                </p>
            )}
            {s.list.length > 0 && (
                <ul className="grid max-h-64 grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-2 overflow-y-auto">
                    {s.list.map((t) => (
                        <LibraryCard
                            key={t.id}
                            name={t.name}
                            badge="New page"
                            picture={
                                t.thumbnail ? (
                                    <img
                                        src={t.thumbnail}
                                        alt=""
                                        loading="lazy"
                                        draggable={false}
                                        className="h-16 w-full rounded-sm bg-surface-muted object-contain"
                                    />
                                ) : (
                                    <span className="flex h-16 items-center justify-center text-ink-subtle">
                                        <Icon name="templates" />
                                    </span>
                                )
                            }
                            onAdd={() => void s.add(t.id)}
                            onRename={(name) => void s.rename(t.id, name)}
                            actions={[
                                {
                                    label: 'Remove',
                                    icon: 'trash',
                                    tone: 'danger',
                                    onClick: () => void s.remove(t.id),
                                },
                            ]}
                        />
                    ))}
                </ul>
            )}
        </PanelSection>
    );
}
