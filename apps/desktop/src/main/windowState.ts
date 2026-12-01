/**
 * The window comes back where it was (DESKTOP.md D2, 2026-12-01). Pure: the main process reads / writes the JSON;
 * this checks it and keeps the window on a screen that still exists.
 */
export interface WindowState {
    x?: number;
    y?: number;
    width: number;
    height: number;
    maximized: boolean;
}
type Rect = { x: number; y: number; width: number; height: number };

export const DEFAULT_WINDOW: WindowState = { width: 1440, height: 900, maximized: false };
const MIN = { width: 800, height: 600 };

const num = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined;

/** A stored state, checked; the window fits a display it overlaps, else it opens centred (no x / y). */
export function restoreWindowState(raw: unknown, displays: readonly Rect[]): WindowState {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<WindowState>;
    const width = Math.max(MIN.width, num(r.width) ?? DEFAULT_WINDOW.width);
    const height = Math.max(MIN.height, num(r.height) ?? DEFAULT_WINDOW.height);
    const x = num(r.x);
    const y = num(r.y);
    const maximized = r.maximized === true;
    if (x === undefined || y === undefined) return { width, height, maximized };
    const screen = displays.find(
        (d) =>
            x < d.x + d.width - 100 &&
            x + width > d.x + 100 &&
            y >= d.y - 10 &&
            y < d.y + d.height - 100,
    );
    if (!screen) return { width, height, maximized };
    return {
        x,
        y,
        width: Math.min(width, screen.width),
        height: Math.min(height, screen.height),
        maximized,
    };
}
