/** Types of the layers slice (createLayersSlice.ts). */
import type * as fabric from 'fabric';
import type { LINK_PROP } from '@/lib/linkedClones';
import type { LayerId } from '../createLayersSlice';

/** A board object as the layers panel reads it (layer props are kept by LAYER_PROPS). */
export type FObj = fabric.FabricObject & {
    id?: LayerId;
    name?: string;
    _locked?: boolean;
    excludeFromLayers?: boolean;
    isHelper?: boolean;
    shapeId?: string;
    isEditing?: boolean;
    /** bumped when the object changes, so the panel redraws its thumbnail */
    __thumbRev?: number;
    __master?: FObj;
    __instances?: FObj[];
    _objects?: FObj[];
    [LINK_PROP]?: string;
};
/** The canvas keeps the disposer of the layer listeners, so binding again replaces them. */
export type LayerCanvas = fabric.Canvas & { __layerUnbind?: () => void };

/** A group or active selection: an object with children. */
export type FGroup = fabric.Group & FObj;
