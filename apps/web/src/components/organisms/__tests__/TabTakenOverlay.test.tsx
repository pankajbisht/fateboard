/** BUG-163: a tab that another tab took over says so and offers to take the board back. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { editorTabs } from '@/lib/storage';
import { TabTakenOverlay } from '../TabTakenOverlay';

afterEach(() => vi.restoreAllMocks());

describe('TabTakenOverlay (BUG-163)', () => {
    it('shows nothing while this tab is the one that saves', () => {
        render(<TabTakenOverlay reload={() => undefined} />);
        expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('appears when another tab takes over, and "Use here" reloads this tab', () => {
        let notify = () => undefined as void;
        vi.spyOn(editorTabs, 'subscribe').mockImplementation((listener) => {
            notify = listener;
            return () => undefined;
        });
        const taken = vi.spyOn(editorTabs, 'isTakenOver').mockReturnValue(false);
        const reload = vi.fn();
        render(<TabTakenOverlay reload={reload} />);

        taken.mockReturnValue(true);
        act(() => notify());

        const dialog = screen.getByRole('alertdialog', {
            name: 'Fateboard is open in another tab',
        });
        expect(dialog).toBeVisible();
        fireEvent.keyDown(dialog, { key: 'Escape' }); // cannot be dismissed: this tab no longer saves
        expect(screen.getByRole('alertdialog')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Use here' }));
        expect(reload).toHaveBeenCalledTimes(1);
    });
});
