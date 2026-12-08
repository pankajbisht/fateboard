import clsx from 'clsx';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../atoms/Icon';
import { FOCUS_RING } from '../atoms/control.styles';
import { useAnchoredPopover } from './useAnchoredPopover';

/**
 * A toolbar button that opens a small panel of options under it (portalled to <body>: toolbars
 * clip their overflow). Closes on a click outside and on Escape, which gives focus back to the
 * button; opening moves focus to the first checked option (or the first menu item). The behaviour is
 * `useAnchoredPopover`, shared with the grid menu.
 */
export function ToolbarPopover({
    label,
    trigger,
    children,
    className,
    disabled = false,
    role = 'dialog',
}: {
    /** Accessible name of the button and the panel; also its tooltip. */
    label: string;
    /** Visible button content (a preview, text...). A chevron is added. */
    trigger: ReactNode;
    /** Content, or a function of `close` for panels that close themselves (an action menu). */
    children: ReactNode | ((close: () => void) => ReactNode);
    className?: string;
    disabled?: boolean;
    /** `menu` for a list of actions (`menuitem` buttons), `dialog` for a panel of options. */
    role?: 'dialog' | 'menu';
}) {
    const { open, setOpen, close, pos, anchorRef, panelRef } =
        useAnchoredPopover<HTMLButtonElement>({
            gap: 6,
            focus: ['[aria-checked="true"]', '[role="menuitem"]:not(:disabled)'],
        });

    return (
        <>
            <button
                ref={anchorRef}
                type="button"
                aria-label={label}
                title={label}
                aria-expanded={open}
                aria-haspopup={role}
                disabled={disabled}
                onClick={() => setOpen((v) => !v)}
                className={clsx(
                    'flex h-[var(--ui-btn)] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2 text-xs text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-surface',
                    open && 'bg-surface-strong',
                    FOCUS_RING,
                )}
            >
                {trigger}
                <Icon name="chevron-down" className="text-ink-subtle" />
            </button>
            {open &&
                createPortal(
                    <div
                        ref={panelRef}
                        role={role}
                        aria-label={label}
                        style={pos}
                        className={clsx(
                            'fixed z-[9999] flex flex-col gap-3 rounded-lg border border-line-strong bg-surface-raised p-3 text-ink shadow-lg',
                            className,
                        )}
                    >
                        {typeof children === 'function' ? children(close) : children}
                    </div>,
                    document.body,
                )}
        </>
    );
}

export default ToolbarPopover;
