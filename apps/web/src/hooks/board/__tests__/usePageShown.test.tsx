/** A refresh shows the page once, at its saved size (BUG-291). */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '@store';
import { SHOW_PAGE_AFTER_MS, usePageShown } from '../usePageShown';

describe('usePageShown', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        useStore.setState({ pageOpened: false });
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('hides the page until the saved board was opened', () => {
        const { result } = renderHook(() => usePageShown());
        expect(result.current).toBe(false);
        act(() => useStore.getState().markPageOpened());
        expect(result.current).toBe(true);
    });

    it('shows it anyway when reading the saved board hangs', () => {
        const { result } = renderHook(() => usePageShown());
        act(() => void vi.advanceTimersByTime(SHOW_PAGE_AFTER_MS - 1));
        expect(result.current).toBe(false);
        act(() => void vi.advanceTimersByTime(1));
        expect(result.current).toBe(true);
    });

    it('a remount (mode switch, back from Settings) shows it at once: the size is in the store', () => {
        useStore.getState().markPageOpened();
        expect(renderHook(() => usePageShown()).result.current).toBe(true);
    });
});
