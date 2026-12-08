import { Fragment } from 'react';
import { Icon } from '@/components/atoms/Icon';
import {
    activeButton,
    buttonBase,
    inactiveButton,
    railButtonBase,
    phoneActiveBar,
    phoneRailBar,
    railWidthCss,
    sideRail,
} from '../sidebar.const';
import type { SidebarItem } from '../../editorsidebar/editorsidebar.type';
import { useT } from '@/hooks/useT';

interface SidebarRailProps {
    items: SidebarItem[];
    activeId: string | null;
    /** Pressed state per item; default = the last clicked item (`activeId`). */
    isPressed?: (item: SidebarItem) => boolean;
    expanded: boolean;
    canExpand: boolean;
    width: number;
    onSelect: (item: SidebarItem) => void;
    onToggle: () => void;
}

export function SidebarRail({
    items,
    activeId,
    isPressed,
    expanded,
    canExpand,
    width,
    onSelect,
    onToggle,
}: SidebarRailProps) {
    const t = useT();
    return (
        <nav
            aria-label="Editor tools and panels"
            style={{ width: railWidthCss(width) }}
            // upright phones: a bar under the board that scrolls sideways
            className={`${sideRail} rail-more overflow-y-auto border-r ${phoneRailBar} max-sm:overflow-x-auto max-sm:overflow-y-hidden`}
        >
            {items.map((item, i) => {
                const active = isPressed ? isPressed(item) : activeId === item.id;
                const prev = items[i - 1];
                // a block of grouped items (Pen / Pencil / Brush) gets a line before and after it
                const split = !!prev && prev.group !== item.group && !!(prev.group || item.group);

                return (
                    <Fragment key={item.id}>
                        {split && (
                            <div
                                role="separator"
                                className="mx-auto my-1 h-px w-6 shrink-0 bg-line max-sm:mx-1 max-sm:my-auto max-sm:h-6 max-sm:w-px"
                            />
                        )}
                        <button
                            type="button"
                            title={
                                item.shortcut
                                    ? `${t(`rail.${item.id}`, item.label)} (${item.shortcut})`
                                    : t(`rail.${item.id}`, item.label)
                            }
                            aria-label={t(`rail.${item.id}`, item.label)}
                            aria-pressed={active}
                            disabled={item.disabled}
                            onClick={() => onSelect(item)}
                            className={[
                                railButtonBase,
                                active ? activeButton : inactiveButton,
                            ].join(' ')}
                        >
                            {active && (
                                <span
                                    aria-hidden="true"
                                    className={`absolute left-0 top-2 h-6 w-[3px] rounded-r bg-primary-600 ${phoneActiveBar}`}
                                />
                            )}

                            <Icon name={item.icon} />
                        </button>
                    </Fragment>
                );
            })}

            <div className="flex-1" />

            <button
                type="button"
                title={expanded ? 'Collapse sidebar panel' : 'Expand sidebar panel'}
                aria-label={
                    expanded
                        ? t('rail.collapse', 'Collapse sidebar panel')
                        : t('rail.expand', 'Expand sidebar panel')
                }
                aria-expanded={expanded}
                disabled={!canExpand}
                onClick={onToggle}
                className={`${buttonBase} size-[var(--ui-btn)] shrink-0 text-ink-muted hover:bg-surface-muted hover:text-ink`}
            >
                <Icon
                    name="chevron-left"
                    className={[
                        'text-xs transition-transform duration-200',
                        'motion-reduce:transition-none',
                        expanded ? '' : 'rotate-180',
                    ].join(' ')}
                />
            </button>
        </nav>
    );
}
