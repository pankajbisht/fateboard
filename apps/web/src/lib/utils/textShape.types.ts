/**
 * Types for text shapes (sticky notes, labelled shapes): a fabric.Group of a shape ("box") and an
 * editable Textbox, flagged `isTextShape`. The `__box` / `__text` / `__group` links are runtime
 * references rebuilt after load (see createShapeSlice `attachParts`), never serialized.
 */
import type * as fabric from 'fabric';

export type TextShapeText = fabric.Textbox & { __group?: TextShapeGroup };

export type TextShapeGroup = fabric.Group & {
    isTextShape?: boolean;
    /** share of the box width the text may use (0..1) */
    textInset?: number;
    __box?: fabric.FabricObject;
    __text?: TextShapeText;
};

export interface TextShapeParts {
    box: fabric.FabricObject | undefined;
    text: TextShapeText | undefined;
}
