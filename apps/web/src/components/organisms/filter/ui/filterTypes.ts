// Types of the image filter engine (filterEngine.ts).
import type * as fabric from 'fabric';

/* ======================================================
   TYPES
====================================================== */

/** Any Fabric image filter: exactly what `FabricImage.filters` holds. */
export type AnyFilter = fabric.FabricImage['filters'][number];

/** An image that carries its filter settings (saved with the board). */
export type FilterImage = fabric.FabricImage & { filterState?: Partial<FilterState> };

/** The source pixels of an image: img / canvas / video, sized by whichever field it has. */
export type SourceElement = CanvasImageSource & {
    naturalWidth?: number;
    naturalHeight?: number;
    videoWidth?: number;
    videoHeight?: number;
    width?: number;
    height?: number;
};

export type NumericKey =
    | 'exposure' // -1 → 1
    | 'brightness' // -1 → 1
    | 'contrast' // -1 → 1
    | 'gamma' // 0.2 → 2.2 (1 = neutral)
    | 'fade' // 0 → 1 (lifts blacks, matte look)
    | 'opacity' // 0 → 1 (object opacity)
    | 'saturation' // -1 → 1
    | 'vibrance' // -1 → 1
    | 'hue' // -1 → 1 (Fabric v6 range, 1 = 180deg)
    | 'temperature' // -1 → 1 (cool → warm)
    | 'tint' // -1 → 1 (green → magenta)
    | 'sharpen' // 0 → 1
    | 'blur' // 0 → 1
    | 'noise' // 0 → 1
    | 'pixelate' // 1 → 20 (1 = neutral)
    | 'threshold' // 0 → 1 (0 = off, black/white cut-off)
    | 'tintAmount' // 0 → 1 (color overlay strength)
    | 'removeColorDistance'; // 0 → 1

export type ToggleKey =
    'grayscale' | 'sepia' | 'invert' | 'edge' | 'emboss' | 'duotone' | 'removeColor';

export type ColorKey = 'duotoneShadow' | 'duotoneHighlight' | 'tintColor' | 'removeColorValue';

export type MatrixName = 'vintage' | 'polaroid' | 'kodachrome' | 'technicolor' | 'brownie';

export type PresetKey =
    | 'none'
    | 'vivid'
    | 'dramatic'
    | 'cinematic'
    | 'noir'
    | 'warm'
    | 'cool'
    | 'faded'
    | 'matte'
    | 'vintage'
    | 'polaroid'
    | 'kodachrome'
    | 'technicolor'
    | 'brownie'
    | 'sunset'
    | 'ocean'
    | 'sharpPro';

export type FilterState = Record<NumericKey, number> &
    Record<ToggleKey, boolean> &
    Record<ColorKey, string> & {
        matrix: MatrixName | null;
        matrixAmount: number; // 0 → 1
        preset: PresetKey | null;
        presetIntensity: number; // 0 → 1
    };
