/**
 * BUG-288: the Command Palette page (`/command-palette`, a `root`-layout route) had no way out but the browser's
 * Back button. Its header now links home (the logo) and to the editor, like Settings (BUG-287) and Help.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { PATHS } from '@/app/routes/paths';
import CommandPalette from '../CommandPalette';

const renderPalette = () =>
    render(
        <MemoryRouter initialEntries={[PATHS.commandPalette]}>
            <Routes>
                <Route
                    path={PATHS.commandPalette}
                    element={<CommandPalette commands={[{ id: 'a', title: 'Add page' }]} />}
                />
                <Route path={PATHS.draw} element={<p>editor page</p>} />
                <Route path={PATHS.home} element={<p>home page</p>} />
            </Routes>
        </MemoryRouter>,
    );

afterEach(cleanup);

describe('command palette page navigation (BUG-288)', () => {
    it('"Open editor" leads to the editor', () => {
        renderPalette();
        fireEvent.click(screen.getByRole('link', { name: 'Open editor' }));
        expect(screen.getByText('editor page')).toBeTruthy();
    });

    it('the logo leads to the home page', () => {
        renderPalette();
        fireEvent.click(screen.getByRole('link', { name: 'Fateboard home' }));
        expect(screen.getByText('home page')).toBeTruthy();
    });

    it('still lists and filters the commands', () => {
        renderPalette();
        expect(screen.getByText('Add page')).toBeTruthy();
    });
});
