import type { Canvas } from 'fabric';
import { uiPrefsStorage } from '@/lib/storage';
import { createAnimationOverlay } from '@/animation/overlay/animationOverlay';
import type { Tracks } from '@/animation/engine';
import type { DocLayer } from '@/lib/canvas/docLayers';
import type { SliceCreator } from '../types';

/**
 * The bottom timeline dock and its board overlays (owner request 2026-11-17: animation lives at the bottom,
 * as in other animation tools). View state only, per browser (`uiPrefsStorage` section `timeline`): the
 * animation itself stays in the Animation slice and the page document.
 *
 * Overlays (onion skin, motion path) are painted by `paintAnimationOverlay`, which the layer compositor
 * calls through its `paintOverlay` hook (createPageLayersSlice): only on the editor's own canvas, only while
 * the timeline is open.
 */

export const TIMELINE_MIN_HEIGHT = 160;
export const TIMELINE_MAX_HEIGHT = 1200;
export const TIMELINE_DEFAULT_HEIGHT = 300;
const PREFS_SECTION = 'timeline';
/** One write after a drag or a burst of changes settles. */
const SAVE_DELAY_MS = 400;

export interface OnionSkin {
    on: boolean;
    /** ghosts on each side of the playhead */
    count: number;
    /** frames between two ghosts */
    step: number;
    /** opacity of the nearest ghost (farther ones fade) */
    opacity: number;
    /** ghosts every `step` frames, or at the keyframes and drawings next to the playhead (ROADMAP F4 9c) */
    mode: OnionMode;
    /** ghosts as outlines (their edges only), so the drawing under them stays clear */
    outline: boolean;
    /** colour of the ghosts before the playhead */
    before: string;
    /** colour of the ghosts after it */
    after: string;
}
export const ONION_MODES = ['frames', 'keys'] as const;
export type OnionMode = (typeof ONION_MODES)[number];

export const ONION_DEFAULTS: OnionSkin = {
    on: false,
    count: 2,
    step: 3,
    opacity: 0.35,
    mode: 'frames',
    outline: false,
    before: '#ef4444',
    after: '#16a34a',
};
export const ONION_LIMITS = {
    count: [1, 5],
    step: [1, 30],
    opacity: [0.05, 0.8],
} as const;
/** How strongly the light table shows the layers you are not drawing on. */
export const LIGHT_TABLE_FADE = 0.3;

export interface TimelinePrefs {
    open: boolean;
    height: number;
    onionSkin: OnionSkin;
    motionPath: boolean;
    lightTable: boolean;
}

const clamp = (v: number, [a, b]: readonly [number, number]) => Math.min(b, Math.max(a, v));
const num = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;

const hex = (v: unknown) =>
    typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined;

function sanitizeOnion(raw: unknown, base: OnionSkin): OnionSkin {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
        on: typeof o.on === 'boolean' ? o.on : base.on,
        count: Math.round(clamp(num(o.count, base.count), ONION_LIMITS.count)),
        step: Math.round(clamp(num(o.step, base.step), ONION_LIMITS.step)),
        opacity: clamp(num(o.opacity, base.opacity), ONION_LIMITS.opacity),
        mode: ONION_MODES.includes(o.mode as OnionMode) ? (o.mode as OnionMode) : base.mode,
        outline: typeof o.outline === 'boolean' ? o.outline : base.outline,
        before: hex(o.before) ?? base.before,
        after: hex(o.after) ?? base.after,
    };
}

/** Saved preferences → valid values (anything missing or broken falls back to the default). */
export function sanitizeTimelinePrefs(raw: unknown): TimelinePrefs {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
        open: o.open === true,
        height: Math.round(
            clamp(num(o.height, TIMELINE_DEFAULT_HEIGHT), [
                TIMELINE_MIN_HEIGHT,
                TIMELINE_MAX_HEIGHT,
            ]),
        ),
        onionSkin: sanitizeOnion(o.onionSkin, ONION_DEFAULTS),
        motionPath: o.motionPath === true,
        lightTable: o.lightTable === true,
    };
}

export interface TimelineSlice {
    /** The bottom timeline dock is open. Closing it pauses playback and turns auto-key off (BUG-181). */
    timelineOpen: boolean;
    /** Height of the dock in CSS px (the dock never takes more than 70 % of the window). */
    timelineHeight: number;
    /** Ghosts of the frames before (red) and after (green) the playhead, while paused. */
    onionSkin: OnionSkin;
    /** Show where animated objects travel (dashed path, a dot per frame, a diamond per keyframe). */
    motionPath: boolean;
    /** Light table: while the timeline is open, layers other than the active one show faded (board only). */
    lightTable: boolean;
    setTimelineOpen: (open: boolean) => void;
    toggleTimeline: () => void;
    setTimelineHeight: (px: number) => void;
    setOnionSkin: (patch: Partial<OnionSkin>) => void;
    setMotionPath: (on: boolean) => void;
    setLightTable: (on: boolean) => void;
    /** Board opacity of a leaf layer (layer compositor `layerFade`): the light table fades the others. */
    layerFade: (leafId: string) => number;
    /** Paints the overlays on a context in scene coordinates (layer compositor `paintOverlay`). */
    paintAnimationOverlay: (ctx: CanvasRenderingContext2D) => void;
}

type Peers = TimelineSlice & {
    canvas?: (Canvas & { docLayers?: DocLayer[] }) | null;
    activeLayerId?: string | null;
    tracks?: Tracks;
    currentTime?: number;
    animFps?: number;
    animDuration?: number;
    isPlaying?: boolean;
    exportState?: { status: string };
};

export const createTimelineSlice: SliceCreator<TimelineSlice> = (set, get, store) => {
    const peers = () => get() as Peers;
    const saved = sanitizeTimelinePrefs(uiPrefsStorage.load(PREFS_SECTION));
    const overlay = createAnimationOverlay();
    let saveTimer: ReturnType<typeof setTimeout> | null = null;

    const save = () => {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            saveTimer = null;
            const s = peers();
            const prefs: TimelinePrefs = {
                open: s.timelineOpen,
                height: s.timelineHeight,
                onionSkin: s.onionSkin,
                motionPath: s.motionPath,
                lightTable: s.lightTable,
            };
            if (!uiPrefsStorage.save(PREFS_SECTION, prefs))
                console.error('[timeline] could not save the timeline preferences');
        }, SAVE_DELAY_MS);
    };

    // a view change repaints the board (only the overlay changes, but it is painted with the objects)
    store?.subscribe?.((next: Peers, prev: Peers) => {
        const view =
            next.timelineOpen !== prev.timelineOpen ||
            next.onionSkin !== prev.onionSkin ||
            next.motionPath !== prev.motionPath;
        const table = next.lightTable !== prev.lightTable;
        // the light table fades every layer but the active one
        if (table || (next.lightTable && next.activeLayerId !== prev.activeLayerId))
            next.canvas?.requestRenderAll();
        if (view || table || next.timelineHeight !== prev.timelineHeight) save();
        if (!view) return;
        if (!next.timelineOpen || (!next.onionSkin.on && !next.motionPath)) overlay.release();
        next.canvas?.requestRenderAll();
    });

    return {
        timelineOpen: saved.open,
        timelineHeight: saved.height,
        onionSkin: saved.onionSkin,
        motionPath: saved.motionPath,
        lightTable: saved.lightTable,

        setTimelineOpen: (open) => set({ timelineOpen: open }),
        toggleTimeline: () => set({ timelineOpen: !peers().timelineOpen }),
        setTimelineHeight: (px) => {
            if (!Number.isFinite(px)) return;
            const h = Math.round(clamp(px, [TIMELINE_MIN_HEIGHT, TIMELINE_MAX_HEIGHT]));
            if (h !== peers().timelineHeight) set({ timelineHeight: h });
        },
        // a bad value keeps the current setting
        setOnionSkin: (patch) => {
            const cur = peers().onionSkin;
            set({ onionSkin: sanitizeOnion({ ...cur, ...patch }, cur) });
        },
        setMotionPath: (on) => set({ motionPath: on }),
        setLightTable: (on) => set({ lightTable: on }),
        layerFade: (id) => {
            const s = peers();
            return s.timelineOpen && s.lightTable && id !== s.activeLayerId ? LIGHT_TABLE_FADE : 1;
        },

        paintAnimationOverlay: (ctx) => {
            const s = peers();
            if (!s.timelineOpen || !s.canvas || (!s.onionSkin.on && !s.motionPath)) return;
            try {
                overlay.paint(ctx, {
                    canvas: s.canvas,
                    layers: s.canvas.docLayers ?? [],
                    tracks: s.tracks ?? {},
                    time: s.currentTime ?? 0,
                    fps: s.animFps ?? 30,
                    duration: s.animDuration ?? 0,
                    busy: !!s.isPlaying || s.exportState?.status === 'rendering',
                    onionSkin: s.onionSkin,
                    motionPath: s.motionPath,
                });
            } catch (err) {
                // a broken overlay must never break the board's render
                console.error('[timeline] overlay paint failed', err);
            }
        },
    };
};
