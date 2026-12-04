import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOW, restoreWindowState } from '../windowState';

const screen = { x: 0, y: 0, width: 1920, height: 1080 };

describe('window state', () => {
    it('defaults without a saved state', () => {
        expect(restoreWindowState(undefined, [screen])).toEqual(DEFAULT_WINDOW);
    });

    it('comes back where it was on a screen that still exists', () => {
        expect(
            restoreWindowState({ x: 100, y: 50, width: 1200, height: 800, maximized: true }, [
                screen,
            ]),
        ).toEqual({
            x: 100,
            y: 50,
            width: 1200,
            height: 800,
            maximized: true,
        });
    });

    it('opens centred when its screen is gone, and never smaller than the minimum', () => {
        expect(restoreWindowState({ x: 5000, y: 50, width: 10, height: 10 }, [screen])).toEqual({
            width: 800,
            height: 600,
            maximized: false,
        });
    });

    it('fits a too-big window to its screen', () => {
        const s = restoreWindowState({ x: 0, y: 0, width: 4000, height: 3000 }, [screen]);
        expect([s.width, s.height]).toEqual([1920, 1080]);
    });
});
