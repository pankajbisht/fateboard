/** "Describe your character" (local AI, desktop app only). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useStore } from '@store';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import type { LocalAiAnswer } from '@/platform';
import { StudioDescribe } from '../StudioDescribe';

const ai = vi.hoisted(() => ({ can: true, ask: vi.fn() }));
vi.mock('@/platform', () => ({
    platform: () => ({ can: { localAi: ai.can }, askLocalAi: ai.ask }),
}));

const good: LocalAiAnswer = {
    ok: true,
    value: JSON.stringify({ name: 'Yumi', hair: { style: 'ponytail-high', color: '#ffc0cb' } }),
};
const start = fromRecipe(RECIPES[0], 'start');
const box = () => screen.getByRole('textbox', { name: 'Describe your character' });
const create = () => screen.getByRole('button', { name: /Create character|Creating/ });
const describeIt = (text = 'a cheerful woman with a pink ponytail') => {
    fireEvent.change(box(), { target: { value: text } });
    fireEvent.click(create());
};

beforeEach(() => {
    ai.can = true;
    ai.ask.mockReset().mockResolvedValue(good);
    useStore.setState({
        characterStudioOpen: true,
        studioMode: 'character',
        studioCharacter: start,
        studioPast: [],
    });
});
afterEach(() => {
    cleanup();
    useStore.setState({ characterStudioOpen: false, studioCharacter: null, studioPast: [] });
});

describe('Describe your character', () => {
    it('is not shown where there is no local AI (the website)', () => {
        ai.can = false;
        const { container } = render(<StudioDescribe />);
        expect(container.innerHTML).toBe('');
    });

    it('makes the character, as one studio undo step', async () => {
        render(<StudioDescribe />);
        expect(create()).toHaveProperty('disabled', true);
        describeIt();
        await waitFor(() => expect(useStore.getState().studioCharacter!.name).toBe('Yumi'));
        expect(ai.ask).toHaveBeenCalledWith(
            expect.objectContaining({ prompt: 'a cheerful woman with a pink ponytail' }),
        );
        act(() => useStore.getState().studioUndo());
        expect(useStore.getState().studioCharacter!.name).toBe(start.name);
    });

    it('says what went wrong and keeps the text and the character', async () => {
        ai.ask.mockResolvedValue({
            ok: false,
            error: { code: 'not-installed', message: 'Ollama is not installed on this computer.' },
        });
        render(<StudioDescribe />);
        describeIt('a wizard');
        expect((await screen.findByRole('alert')).textContent).toContain('not installed');
        expect(box()).toHaveProperty('value', 'a wizard');
        expect(useStore.getState().studioCharacter).toBe(start);

        ai.ask.mockResolvedValue({ ok: true, value: 'Sure! Here is' });
        fireEvent.click(create());
        await waitFor(() =>
            expect(screen.getByRole('alert').textContent).toContain('could not be used'),
        );
        expect(useStore.getState().studioCharacter).toBe(start);
    });

    it('a late answer never replaces another character or a closed studio', async () => {
        let finish: (a: LocalAiAnswer) => void = () => {};
        ai.ask.mockImplementation(() => new Promise<LocalAiAnswer>((r) => (finish = r)));
        render(<StudioDescribe />);
        describeIt();
        await waitFor(() => expect(ai.ask).toHaveBeenCalled());
        const other = fromRecipe(RECIPES[1], 'other');
        act(() => useStore.setState({ studioCharacter: other }));
        await act(async () => finish(good));
        expect(useStore.getState().studioCharacter).toBe(other);
        // dropped, but not silently
        expect(screen.getByRole('alert').textContent).toContain('another character');

        describeIt();
        await waitFor(() => expect(ai.ask).toHaveBeenCalledTimes(2));
        act(() => useStore.setState({ characterStudioOpen: false }));
        await act(async () => finish(good));
        expect(useStore.getState().studioCharacter).toBe(other);
    });
});
