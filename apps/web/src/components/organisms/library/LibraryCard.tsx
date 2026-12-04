import clsx from 'clsx';
import { useState, type ReactNode } from 'react';
import { FOCUS_RING } from '../../atoms/control.styles';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import Input from '../../atoms/Input';

export interface CardAction {
    label: string;
    icon: Parameters<typeof Icon>[0]['name'];
    onClick: () => void;
    tone?: 'danger';
    active?: boolean;
}

/**
 * One Library card: picture + name (click = add, drag = drop on the page or the stage), a kind badge, and its
 * actions as small always-visible buttons (no hover-only UI, BUG-214). Renaming edits the name in place.
 */
export function LibraryCard({
    name,
    badge,
    picture,
    onAdd,
    drag,
    actions = [],
    onRename,
}: {
    name: string;
    badge: string;
    picture: ReactNode;
    onAdd: () => void;
    /** [type, value] put on the drag */
    drag?: [string, string];
    actions?: CardAction[];
    onRename?: (name: string) => void;
}) {
    const [renaming, setRenaming] = useState(false);
    const [draft, setDraft] = useState(name);
    const commit = () => {
        setRenaming(false);
        if (draft.trim() && draft.trim() !== name) onRename?.(draft);
    };

    return (
        <li className="flex flex-col gap-0.5 rounded-md border border-line p-1">
            <button
                type="button"
                draggable={!!drag}
                aria-label={`Add ${name}`}
                title={`${name}: click to add${drag ? ', or drag onto the page' : ''}`}
                onClick={onAdd}
                onDragStart={(e) => {
                    if (!drag) return;
                    e.dataTransfer.setData(drag[0], drag[1]);
                    e.dataTransfer.effectAllowed = 'copy';
                }}
                className={clsx(
                    'flex w-full flex-col items-stretch gap-0.5 rounded-sm text-left transition-colors hover:bg-surface-strong',
                    drag && 'cursor-grab active:cursor-grabbing',
                    FOCUS_RING,
                )}
            >
                {picture}
                {!renaming && (
                    <span className="truncate px-0.5 text-[11px] text-ink" title={name}>
                        {name}
                    </span>
                )}
            </button>
            {renaming && (
                <Input
                    autoFocus
                    aria-label={`New name for ${name}`}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') commit();
                        if (e.key === 'Escape') {
                            setDraft(name);
                            setRenaming(false);
                        }
                    }}
                />
            )}
            <div className="flex items-center gap-0.5">
                <span className="mr-auto truncate rounded-sm bg-surface-strong px-1 text-[10px] text-ink-muted">
                    {badge}
                </span>
                {onRename && (
                    <IconButton
                        size="sm"
                        aria-label={`Rename ${name}`}
                        title="Rename"
                        icon={<Icon name="pencil-line" />}
                        onClick={() => {
                            setDraft(name);
                            setRenaming(true);
                        }}
                    />
                )}
                {actions.map((a) => (
                    <IconButton
                        key={a.label}
                        size="sm"
                        aria-label={`${a.label} ${name}`}
                        title={a.label}
                        tone={a.tone}
                        active={a.active}
                        icon={<Icon name={a.icon} />}
                        onClick={a.onClick}
                    />
                ))}
            </div>
        </li>
    );
}
