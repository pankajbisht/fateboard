import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * The one behaviour of a popover under a toolbar button (portalled to <body>: toolbars clip their overflow):
 * placed under the anchor (and again on resize), closed by a click outside or by Escape, which gives focus back
 * to the button; opening moves focus to `focus` inside the panel.
 */
export function useAnchoredPopover<A extends HTMLElement>({
    align = 'left',
    gap,
    focus,
}: {
    /** `right`: the panel's right edge lines up with the anchor's. */
    align?: 'left' | 'right';
    gap: number;
    /** Selectors tried in order inside the panel. */
    focus: string[];
}) {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
    const anchorRef = useRef<A>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const selectors = focus.join('|');

    /** Closes and gives focus back to the button. */
    const close = useCallback(() => {
        setOpen(false);
        const a = anchorRef.current;
        (a instanceof HTMLButtonElement ? a : a?.querySelector('button'))?.focus();
    }, []);

    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const r = anchorRef.current?.getBoundingClientRect();
            if (!r) return;
            setPos({
                top: r.bottom + gap,
                ...(align === 'right'
                    ? { right: Math.max(8, window.innerWidth - r.right) }
                    : { left: Math.max(8, r.left) }),
            });
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [open, align, gap]);

    useEffect(() => {
        if (!open) return;
        for (const selector of selectors.split('|')) {
            const target = panelRef.current?.querySelector<HTMLElement>(selector);
            if (!target) continue;
            target.focus();
            break;
        }
        const onDown = (e: PointerEvent) => {
            const t = e.target as Node;
            if (!anchorRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            e.preventDefault();
            close();
        };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown, true);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, selectors, close]);

    return { open, setOpen, close, pos, anchorRef, panelRef };
}
