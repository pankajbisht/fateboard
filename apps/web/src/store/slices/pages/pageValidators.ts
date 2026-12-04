/** Checks for page data read from a file or the autosave (createPagesSlice `normalizePage`). */
import type { AnimationData } from '@/animation/engine';
import type { CanvasPreset } from '@/components/organisms/board/board.type';
import { MAX_PAGE_PX, type CustomPageSize } from '../createPageSlice';

/** A page side the editor can show: a file must not ask for a canvas of any size (BUG-157). */
export const isPageSide = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= MAX_PAGE_PX;

export const isPreset = (p: unknown): p is CanvasPreset =>
    !!p &&
    typeof p === 'object' &&
    isPageSide((p as CanvasPreset).width) &&
    isPageSide((p as CanvasPreset).height);

/** Thumbnails are shown in an `<img>`: only an embedded image, never an address to fetch (BUG-157). */
export const isThumbnail = (t: unknown): t is string =>
    typeof t === 'string' && t.startsWith('data:image/');

export const isAnimationData = (a: unknown): a is AnimationData =>
    !!a &&
    typeof a === 'object' &&
    !!(a as AnimationData).tracks &&
    typeof (a as AnimationData).tracks === 'object';

export const isValidSize = (s: unknown): s is CustomPageSize =>
    !!s && isPageSide((s as CustomPageSize).w) && isPageSide((s as CustomPageSize).h);
