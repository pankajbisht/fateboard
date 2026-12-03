import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import type { SharedStyle } from '@/lib/sharedStyles';
import { matchFontValue } from '@/lib/utils/shapeFonts';
import Button from '../../atoms/Button';
import { FOCUS_RING } from '../../atoms/control.styles';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import Input from '../../atoms/Input';
import { PaintTargetSwatch } from '../../molecules/PaintTargetSwatch';
import { PanelSection } from '../../molecules/PanelSection';

type Run = (action: () => unknown, failed: string) => void;

function StyleRow({ style, run }: { style: SharedStyle; run: Run }) {
    const s = useStore(
        useShallow((st) => ({
            apply: st.applySharedStyle,
            change: st.changeSharedStyle,
            fromSelection: st.changeStyleFromSelection,
            rename: st.renameSharedStyle,
            remove: st.removeSharedStyle,
        })),
    );
    const [draft, setDraft] = useState<string | null>(null);
    const commit = () => {
        if (draft !== null) s.rename(style.id, draft);
        setDraft(null);
    };
    const size =
        style.kind === 'text' ? `${Math.round(Number(style.value.fontSize) || 0)} px` : null;

    return (
        <li className="flex items-center gap-1 rounded-md bg-surface-muted px-1.5 py-1">
            {style.kind === 'color' && (
                <PaintTargetSwatch
                    id={`shared-style-${style.id}`}
                    label={`Color of ${style.name}`}
                    value={style.value}
                    onChange={(hex) => s.change(style.id, hex)}
                />
            )}
            {draft === null ? (
                <button
                    type="button"
                    title={`Use ${style.name} on the selection`}
                    onClick={() => run(() => s.apply(style.id), 'Select something to style first.')}
                    onDoubleClick={() => setDraft(style.name)}
                    style={
                        style.kind === 'text'
                            ? {
                                  fontFamily: matchFontValue(String(style.value.fontFamily ?? '')),
                                  fontWeight: style.value.fontWeight as number,
                                  fontStyle: String(style.value.fontStyle ?? 'normal'),
                              }
                            : undefined
                    }
                    className={`min-w-0 flex-1 truncate rounded-sm px-1 text-left text-sm text-ink hover:bg-surface-strong ${FOCUS_RING}`}
                >
                    {style.name}
                </button>
            ) : (
                <Input
                    autoFocus
                    aria-label={`New name for ${style.name}`}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') commit();
                        if (e.key === 'Escape') setDraft(null);
                    }}
                />
            )}
            {size && <span className="text-xs text-ink-muted">{size}</span>}
            <IconButton
                size="sm"
                aria-label={`Update ${style.name} from the selection`}
                title="Update from the selection: everything that uses it changes"
                icon={<Icon name="rotate" />}
                onClick={() =>
                    run(
                        () => s.fromSelection(style.id),
                        style.kind === 'color'
                            ? 'Select an object with a plain fill color first.'
                            : 'Select a text first.',
                    )
                }
            />
            <IconButton
                size="sm"
                aria-label={`Rename ${style.name}`}
                title="Rename"
                icon={<Icon name="pencil-line" />}
                onClick={() => setDraft(style.name)}
            />
            <IconButton
                size="sm"
                tone="danger"
                aria-label={`Remove ${style.name}`}
                title="Remove"
                icon={<Icon name="trash" />}
                onClick={() => s.remove(style.id)}
            />
        </li>
    );
}

/** Right dock "Styles": the project's colours and text styles; changing one changes everything that uses it. */
export function SharedStylesPanel() {
    const styles = useStore((s) => s.sharedStyles);
    const addColor = useStore((s) => s.addColorStyle);
    const addText = useStore((s) => s.addTextStyle);
    const showToast = useStore((s) => s.showToast);
    const run: Run = (action, failed) => {
        if (!action()) showToast({ message: failed });
    };
    const list = (kind: SharedStyle['kind'], label: string) => {
        const some = styles.filter((s) => s.kind === kind);
        return (
            some.length > 0 && (
                <ul className="flex flex-col gap-1" aria-label={label}>
                    {some.map((s) => (
                        <StyleRow key={s.id} style={s} run={run} />
                    ))}
                </ul>
            )
        );
    };

    return (
        <>
            <PanelSection
                title="Colors"
                description="Click a name to use it. Change the color here and every object that uses it follows, on all pages."
                actions={
                    <Button
                        size="sm"
                        icon="plus"
                        onClick={() =>
                            run(addColor, 'Select an object with a plain fill color first.')
                        }
                    >
                        From selection
                    </Button>
                }
            >
                {list('color', 'Color styles')}
            </PanelSection>
            <PanelSection
                title="Text styles"
                description="Font, size, spacing and alignment under one name, such as Heading or Body."
                actions={
                    <Button
                        size="sm"
                        icon="plus"
                        onClick={() => run(addText, 'Select a text first.')}
                    >
                        From selection
                    </Button>
                }
            >
                {list('text', 'Text styles')}
            </PanelSection>
        </>
    );
}
