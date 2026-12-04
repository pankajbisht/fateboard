/** Types of the canvas slice (createCanvasSlice.ts). */
import type * as fabric from 'fabric';
import type { SliceCreator } from '../../types';

/** A board object as this slice reads it (Fabric object + the app's custom props). */
export type CanvasObject = fabric.FabricObject & {
    _locked?: boolean;
    isTextShape?: boolean;
    customType?: string;
    isEditing?: boolean;
    __text?: fabric.Textbox;
    __group?: fabric.Group;
};
/** The fields this slice reads from Fabric's mouse, selection and object event payloads. */
export type CanvasEvent = {
    e?: MouseEvent & WheelEvent & TouchEvent;
    target?: CanvasObject;
    selected?: CanvasObject[];
    deselected?: CanvasObject[];
    scenePoint?: fabric.Point;
    viewportPoint?: fabric.Point;
    /** path:created */
    path?: fabric.Path;
};
export type SliceSet = Parameters<SliceCreator<object>>[0];
export type SliceGet = Parameters<SliceCreator<object>>[1];

export type EventHandler = (e: CanvasEvent) => void;
