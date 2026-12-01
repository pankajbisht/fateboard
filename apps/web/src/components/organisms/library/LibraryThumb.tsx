import { memo, useMemo } from 'react';
import { parseCharacter } from '@/character/schema/parse';
import { getProp } from '@/props/catalog';
import type { UserProp } from '@/props/userProps';
import { renderScene } from '@/scene/render/renderScene';
import { sceneSvg } from '@/scene/render/toSvg';
import { parseScene } from '@/scene/schema/parse';
import type { ClipKind } from '@/library/clip';
import { Icon, type IconName } from '../../atoms/Icon';
import { CharacterThumb } from '../character/CharacterView';
import { propThumb } from '../props/PropCard';

const KIND_ICON: Record<ClipKind, IconName> = {
    character: 'character',
    scene: 'image',
    prop: 'scene-objects',
    objects: 'shapes',
};

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
export const userPropThumb = (p: UserProp) => (p.kind === 'png' ? p.data : svgUrl(p.data));

/** A card picture drawn from the item's data (characters, scenes, props) or its stored PNG (objects). */
export const LibraryThumb = memo(function LibraryThumb({
    kind,
    data,
    thumb,
    userProps,
}: {
    kind: ClipKind;
    data: unknown;
    thumb?: string;
    userProps: readonly UserProp[];
}) {
    const character = useMemo(
        () => (kind === 'character' ? parseCharacter(data) : null),
        [kind, data],
    );
    const src = useMemo(() => {
        if (thumb) return thumb;
        if (kind === 'scene') {
            const scene = parseScene(data);
            return scene ? svgUrl(sceneSvg(renderScene(scene), 160)) : null;
        }
        if (kind === 'prop') {
            const id = (data as { propId?: string } | null)?.propId ?? '';
            const def = getProp(id);
            if (def) return propThumb(def);
            const mine = userProps.find((p) => p.id === id);
            return mine ? userPropThumb(mine) : null;
        }
        return null;
    }, [kind, data, thumb, userProps]);

    if (character)
        return (
            <div className="h-14 w-full">
                <CharacterThumb character={character} />
            </div>
        );
    if (src)
        return (
            <img
                src={src}
                alt=""
                width={96}
                height={56}
                loading="lazy"
                className="pointer-events-none block h-14 w-full object-contain"
            />
        );
    return (
        <div className="grid h-14 w-full place-items-center text-ink-muted">
            <Icon name={KIND_ICON[kind]} />
        </div>
    );
});
