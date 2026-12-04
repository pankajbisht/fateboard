import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { CLIP_DRAG_TYPE, CLIP_KINDS, filterClips, type ClipKind } from '@/library/clip';
import { PROP_DRAG_TYPE } from '@/props/dragType';
import { Chip } from '../../atoms/Chip';
import Input from '../../atoms/Input';
import { EmptyState } from '../../molecules/EmptyState';
import { PanelSection } from '../../molecules/PanelSection';
import { LibraryCard } from './LibraryCard';
import { LibraryThumb } from './LibraryThumb';

type Filter = ClipKind | 'all';
const badgeOf = (kind: ClipKind) => CLIP_KINDS.find((k) => k.id === kind)?.label ?? kind;
const matches = (name: string, q: string) => !q || name.toLowerCase().includes(q);

/**
 * Library (docs/LIBRARY.md L3): the automatic Clipboard (saved characters and scenes, imported props,
 * canvas copies) on top, then the saved libraries (shown, not copied). Click a card to add it to the page,
 * or into the studio when it is open; drag a card onto the page or the stage.
 */
export default function LibraryPanel() {
    const s = useStore(
        useShallow((st) => ({
            clips: st.clipItems,
            clipStatus: st.clipStatus,
            loadClips: st.loadClips,
            applyClip: st.applyClip,
            placeClipData: st.placeClipData,
            pinClip: st.pinClip,
            renameClip: st.renameClip,
            removeClip: st.removeClip,
            characters: st.characterLibrary,
            characterStatus: st.characterLibraryStatus,
            loadCharacters: st.loadCharacterLibrary,
            openCharacterStudio: st.openCharacterStudio,
            scenes: st.sceneLibrary,
            sceneStatus: st.sceneLibraryStatus,
            loadScenes: st.loadSceneLibrary,
            openSceneStudio: st.openSceneStudio,
            userProps: st.propUserLibrary,
            propStatus: st.propUserLibraryStatus,
            loadProps: st.loadPropLibrary,
        })),
    );
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('all');
    const q = query.trim().toLowerCase();

    useEffect(() => {
        if (s.clipStatus === 'idle') void s.loadClips();
        if (s.characterStatus === 'idle') void s.loadCharacters();
        if (s.sceneStatus === 'idle') void s.loadScenes();
        if (s.propStatus === 'idle') void s.loadProps();
    }, [s]);

    const clips = useMemo(() => filterClips(s.clips, query, filter), [s.clips, query, filter]);
    const show = (kind: ClipKind) => filter === 'all' || filter === kind;
    const characters = show('character') ? s.characters.filter((c) => matches(c.name, q)) : [];
    const scenes = show('scene') ? s.scenes.filter((x) => matches(x.name, q)) : [];
    const props = show('prop') ? s.userProps.filter((p) => matches(p.label, q)) : [];

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
                <Input
                    type="search"
                    aria-label="Search the library"
                    placeholder="Search characters, scenes, props…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
                <div className="flex flex-wrap gap-1" role="group" aria-label="Show">
                    <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
                        All
                    </Chip>
                    {CLIP_KINDS.map((k) => (
                        <Chip key={k.id} active={filter === k.id} onClick={() => setFilter(k.id)}>
                            {k.plural}
                        </Chip>
                    ))}
                </div>
            </div>

            <PanelSection title="Clipboard">
                {clips.length === 0 ? (
                    <EmptyState
                        icon="paste"
                        title={
                            q || filter !== 'all' ? 'Nothing matches' : 'Your clipboard is empty'
                        }
                        description="Copied objects (Ctrl+C), saved characters and scenes, and imported props land here by themselves."
                    />
                ) : (
                    <ul className="grid grid-cols-2 gap-1.5">
                        {clips.map((c) => (
                            <LibraryCard
                                key={c.id}
                                name={c.name}
                                badge={c.pinned ? `${badgeOf(c.kind)} · pinned` : badgeOf(c.kind)}
                                picture={
                                    <LibraryThumb
                                        kind={c.kind}
                                        data={c.data}
                                        thumb={c.thumb}
                                        userProps={s.userProps}
                                    />
                                }
                                onAdd={() => void s.applyClip(c.id)}
                                drag={[CLIP_DRAG_TYPE, c.id]}
                                onRename={(name) => void s.renameClip(c.id, name)}
                                actions={[
                                    {
                                        label: c.pinned ? 'Unpin' : 'Pin',
                                        icon: c.pinned ? 'pin-off' : 'pin',
                                        active: c.pinned,
                                        onClick: () => void s.pinClip(c.id, !c.pinned),
                                    },
                                    {
                                        label: 'Remove',
                                        icon: 'trash-can',
                                        tone: 'danger',
                                        onClick: () => void s.removeClip(c.id),
                                    },
                                ]}
                            />
                        ))}
                    </ul>
                )}
            </PanelSection>

            {characters.length > 0 && (
                <PanelSection title="My characters" collapsible>
                    <ul className="grid grid-cols-2 gap-1.5">
                        {characters.map((c) => (
                            <LibraryCard
                                key={c.id}
                                name={c.name}
                                badge="Character"
                                picture={
                                    <LibraryThumb
                                        kind="character"
                                        data={c}
                                        userProps={s.userProps}
                                    />
                                }
                                onAdd={() =>
                                    void s.placeClipData({
                                        kind: 'character',
                                        name: c.name,
                                        key: `character:${c.id}`,
                                        data: c,
                                    })
                                }
                                actions={[
                                    {
                                        label: 'Open in studio',
                                        icon: 'pencil-line',
                                        onClick: () => void s.openCharacterStudio(c),
                                    },
                                ]}
                            />
                        ))}
                    </ul>
                </PanelSection>
            )}

            {scenes.length > 0 && (
                <PanelSection title="My scenes" collapsible>
                    <ul className="grid grid-cols-2 gap-1.5">
                        {scenes.map((x) => (
                            <LibraryCard
                                key={x.id}
                                name={x.name}
                                badge="Scene"
                                picture={
                                    <LibraryThumb kind="scene" data={x} userProps={s.userProps} />
                                }
                                onAdd={() =>
                                    void s.placeClipData({
                                        kind: 'scene',
                                        name: x.name,
                                        key: `scene:${x.id}`,
                                        data: x,
                                    })
                                }
                                actions={[
                                    {
                                        label: 'Open in studio',
                                        icon: 'pencil-line',
                                        onClick: () => void s.openSceneStudio(x),
                                    },
                                ]}
                            />
                        ))}
                    </ul>
                </PanelSection>
            )}

            {props.length > 0 && (
                <PanelSection title="My props" collapsible>
                    <ul className="grid grid-cols-2 gap-1.5">
                        {props.map((p) => (
                            <LibraryCard
                                key={p.id}
                                name={p.label}
                                badge="Prop"
                                picture={
                                    <LibraryThumb
                                        kind="prop"
                                        data={{ propId: p.id }}
                                        userProps={s.userProps}
                                    />
                                }
                                onAdd={() =>
                                    void s.placeClipData({
                                        kind: 'prop',
                                        name: p.label,
                                        key: `prop:${p.id}`,
                                        data: { propId: p.id },
                                    })
                                }
                                drag={[PROP_DRAG_TYPE, p.id]}
                            />
                        ))}
                    </ul>
                </PanelSection>
            )}
        </div>
    );
}
