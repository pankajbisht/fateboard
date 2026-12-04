/**
 * BUG-287: the settings page had no way out (only the browser's Back button). Its sidebar header now links home
 * (the logo) and to the editor, like the Help page.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { PATHS } from '@/app/routes/paths';
import EditorSettingPage from '../EditorSettingPage';

const renderSettings = () =>
    render(
        <MemoryRouter initialEntries={[PATHS.setting]}>
            <Routes>
                <Route path={PATHS.setting} element={<EditorSettingPage />} />
                <Route path={PATHS.draw} element={<p>editor page</p>} />
                <Route path={PATHS.home} element={<p>home page</p>} />
            </Routes>
        </MemoryRouter>,
    );

afterEach(cleanup);

describe('settings page navigation (BUG-287)', () => {
    it('"Open editor" leads to the editor', () => {
        renderSettings();
        fireEvent.click(screen.getByRole('link', { name: 'Open editor' }));
        expect(screen.getByText('editor page')).toBeTruthy();
    });

    it('the logo leads to the home page', () => {
        renderSettings();
        fireEvent.click(screen.getByRole('link', { name: 'Fateboard home' }));
        expect(screen.getByText('home page')).toBeTruthy();
    });
});
