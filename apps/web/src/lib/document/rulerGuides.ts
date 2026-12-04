/**
 * Ruler guides (Figma, Photoshop, InDesign): lines dragged out of the rulers, in page px. Stored per page on the canvas
 * (`canvas.rulerGuides`, listed in CUSTOM_PROPS), so pages, undo, autosave and files carry them. Never exported. Pure.
 */
export type GuideAxis = 'x' | 'y';

/** `x` = vertical lines at these x, `y` = horizontal lines at these y. */
export interface RulerGuides {
    x: number[];
    y: number[];
}

/** More than anyone needs; keeps a damaged file from filling the board. */
export const MAX_GUIDES = 100;
const LIMIT = 100_000;

const positions = (v: unknown): number[] =>
    Array.isArray(v)
        ? v
              .filter((n): n is number => typeof n === 'number' && Math.abs(n) <= LIMIT)
              .slice(0, MAX_GUIDES)
        : [];

export function normalizeRulerGuides(input: unknown): RulerGuides {
    const g = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    return { x: positions(g.x), y: positions(g.y) };
}

/** `to` null removes the guide; `index` null adds one. */
export function changeGuide(
    guides: RulerGuides,
    axis: GuideAxis,
    index: number | null,
    to: number | null,
): RulerGuides {
    const list = [...guides[axis]];
    if (index === null) {
        if (to !== null && list.length < MAX_GUIDES) list.push(to);
    } else if (index in list) {
        if (to === null) list.splice(index, 1);
        else list[index] = to;
    }
    return { ...guides, [axis]: list };
}
