import { useEffect, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import { CLIP_DRAG_TYPE, CLIP_KINDS, filterClips } from '@/library/clip';
import { PanelSection } from '../../molecules/PanelSection';
import { LibraryCard } from './LibraryCard';
import { LibraryThumb } from './LibraryThumb';

/**
 * The clipboard inside the Scene Studio (docs/LIBRARY.md L4): characters join the cast, props stand on the
 * stage, a scene opens for editing. Canvas copies (objects) only go on pages, so they are not listed here.
 */
export function StudioClipboard() {
    const s = useStore(
        useShallow((st) => ({
            clips: st.clipItems,
            status: st.clipStatus,
            load: st.loadClips,
            apply: st.applyClip,
            userProps: st.propUserLibrary,
        })),
    );
    useEffect(() => {
        if (s.status === 'idle') void s.load();
    }, [s]);
    const clips = useMemo(
        () =>
            filterClips(s.clips, '', 'all')
                .filter((c) => c.kind !== 'objects')
                .slice(0, 8),
        [s.clips],
    );
    if (clips.length === 0) return null;

    return (
        <PanelSection title="From your clipboard" collapsible>
            <ul className="grid grid-cols-2 gap-1.5">
                {clips.map((c) => (
                    <LibraryCard
                        key={c.id}
                        name={c.name}
                        badge={CLIP_KINDS.find((k) => k.id === c.kind)?.label ?? c.kind}
                        picture={
                            <LibraryThumb
                                kind={c.kind}
                                data={c.data}
                                thumb={c.thumb}
                                userProps={s.userProps}
                            />
                        }
                        onAdd={() => void s.apply(c.id)}
                        drag={[CLIP_DRAG_TYPE, c.id]}
                    />
                ))}
            </ul>
        </PanelSection>
    );
}
