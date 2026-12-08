import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NumberField } from '../NumberField';

describe('Escape in a dialog field (BUG-198)', () => {
    it('the first Escape reverts a changed value and is marked handled; the next is not', () => {
        const onCommit = vi.fn();
        render(<NumberField aria-label="Red" value={10} onCommit={onCommit} escapeRevertsFirst />);
        const input = screen.getByRole('spinbutton', { name: 'Red' }) as HTMLInputElement;
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: '99' } });
        expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(false); // preventDefault called
        expect(input.value).toBe('10');
        expect(fireEvent.keyDown(input, { key: 'Escape' })).toBe(true);
        expect(onCommit).not.toHaveBeenCalled();
    });
});
