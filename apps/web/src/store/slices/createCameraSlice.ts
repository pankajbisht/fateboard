import type { Canvas } from 'fabric';
import { defineCanvasProp, type CanvasProp } from '@/lib/canvas/canvasProp';
import { NO_CAMERA, normalizeCamera, type CameraMove } from '@/animation/camera';
import type { SliceCreator } from '../types';

/**
 * Camera move of the open page (ROADMAP F4 8b, 2026-12-01): a canvas-level prop (`cameraMove`, CUSTOM_PROPS), so it
 * is saved with the page and travels with undo; this slice mirrors it for the Export pane. Only exports follow it.
 */
export interface CameraSlice {
    cameraMove: CameraMove;
    /** Changes the open page's camera move (one undo step). */
    setCameraMove: (patch: Partial<CameraMove>) => void;
}

type Peers = CameraSlice & { canvas?: Canvas | null; saveState?: () => void };

export const createCameraSlice: SliceCreator<CameraSlice> = (set, get, store) => {
    const peers = () => get() as Peers;
    let bound: Canvas | null = null;
    let prop: CanvasProp<CameraMove> | null = null;
    let offCleared: (() => void) | null = null;
    store?.subscribe?.((state: Peers) => {
        const canvas = state.canvas ?? null;
        if (canvas === bound) return;
        offCleared?.();
        prop?.release();
        prop = null;
        offCleared = null;
        bound = canvas;
        if (!canvas) return;
        prop = defineCanvasProp(canvas, 'cameraMove', normalizeCamera, (cameraMove) =>
            set({ cameraMove }, false, 'camera/mirror'),
        );
        const p = prop;
        offCleared = canvas.on('canvas:cleared', () => p.reset());
    });

    return {
        cameraMove: NO_CAMERA,
        setCameraMove: (patch) => {
            const canvas = peers().canvas as (Canvas & { cameraMove?: unknown }) | null | undefined;
            if (!canvas) return;
            canvas.cameraMove = { ...get().cameraMove, ...patch };
            peers().saveState?.();
        },
    };
};
