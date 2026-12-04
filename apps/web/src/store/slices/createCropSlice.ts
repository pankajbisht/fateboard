import type { Canvas, FabricImage } from 'fabric';
import {
    cropOf,
    croppable,
    fullCrop,
    ratioCrop,
    setCrop,
    type CropRect,
} from '@/lib/canvas/imageCrop';
import { enterCropMode } from '@/lib/canvas/cropMode';
import type { SliceCreator } from '../types';

/**
 * Image crop on the board (2026-12-03): double-click a picture (or Crop in its bar), drag the edges or the picture, then
 * Done (handles: lib/canvas/cropMode). One undo step; the picture keeps all its pixels, so a crop can be opened again
 * and reset.
 */
export interface CropSlice {
    croppingImage: boolean;
    /** Crops the selected picture; false when it is not one unlocked picture. */
    startImageCrop: () => boolean;
    /** A width / height ratio, or null for the whole picture. */
    setImageCropRatio: (ratio: number | null) => void;
    /** Ends cropping; `keep: false` puts the picture back as it was. */
    endImageCrop: (keep?: boolean) => void;
}

type Peers = CropSlice & {
    canvas?: Canvas | null;
    activeTool?: string;
    pauseHistory?: () => void;
    resumeHistory?: () => void;
    saveState?: (immediate?: boolean) => void;
    persist?: () => void;
    updateFromFabric?: (obj?: unknown) => void;
};

type Before = CropRect & { left: number; top: number };

export const createCropSlice: SliceCreator<CropSlice> = (set, get, store) => {
    const peers = () => get() as unknown as Peers;
    let session: { image: FabricImage; before: Before; exit: () => void } | null = null;

    // a double-click on a picture opens its crop; leaving the picture (a click elsewhere, a tool, a page) keeps it
    let bound: Canvas | null = null;
    let offs: (() => void)[] = [];
    const bind = (canvas: Canvas) => [
        canvas.on('mouse:dblclick', ({ target }) => {
            if (session) {
                get().endImageCrop();
                return;
            }
            if (peers().activeTool === 'select' && croppable(target)) get().startImageCrop();
        }),
        canvas.on('selection:updated', () => get().endImageCrop()),
        canvas.on('selection:cleared', () => get().endImageCrop()),
        canvas.on('object:removed', ({ target }) => {
            if (target === session?.image) get().endImageCrop();
        }),
    ];
    store?.subscribe?.((s: Peers) => {
        if (session && s.activeTool !== 'select') get().endImageCrop();
        const canvas = s.canvas ?? null;
        if (canvas === bound) return;
        if (session && session.image.canvas !== canvas) get().endImageCrop();
        offs.forEach((off) => off());
        bound = canvas;
        offs = canvas ? bind(canvas) : [];
    });

    const refresh = (image: FabricImage) => {
        peers().updateFromFabric?.(image);
        image.canvas?.requestRenderAll();
    };

    return {
        croppingImage: false,

        startImageCrop: () => {
            const { canvas } = peers();
            const image = canvas?.getActiveObject();
            if (!canvas || session || !croppable(image)) return false;
            const { left, top } = image;
            session = {
                image,
                before: { ...cropOf(image), left, top },
                exit: enterCropMode(image),
            };
            peers().saveState?.(true); // an edit still waiting is its own undo step
            peers().pauseHistory?.(); // every drag would be a step
            set({ croppingImage: true }, false, 'crop/start');
            return true;
        },

        setImageCropRatio: (ratio) => {
            if (!session) return;
            const { image } = session;
            const full = fullCrop(image);
            setCrop(image, ratio ? ratioCrop(full, cropOf(image), ratio) : full);
            refresh(image);
        },

        endImageCrop: (keep = true) => {
            if (!session) return;
            const { image, before, exit } = session;
            session = null; // first: the calls below fire events that come back here
            exit();
            if (!keep) {
                image.set(before);
                image.setCoords();
            }
            const now = cropOf(image);
            const changed = (Object.keys(now) as (keyof CropRect)[]).some(
                (k) => now[k] !== before[k],
            );
            peers().resumeHistory?.();
            set({ croppingImage: false }, false, 'crop/end');
            refresh(image);
            // a picture deleted while cropping: its removal was not recorded either
            if (!changed && image.canvas) return;
            peers().saveState?.(true);
            peers().persist?.();
        },
    };
};
