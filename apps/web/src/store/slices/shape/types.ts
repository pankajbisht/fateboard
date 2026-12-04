/** Types of the shape slice (createShapeSlice.ts), kept here so the slice stays under its size ceiling. */
import type * as fabric from 'fabric';
import type { ShapeDef } from '@hooks/shape/shapeCatalog';
import type { Connector, ConnectorMode, ConnectorStylePatch } from '@/lib/utils/shapeConnectors';

export interface NormalizedPath {
    d: string;
    w: number;
    h: number;
    open: boolean;
}

export interface ShapeResult {
    ok: boolean;
    error?: string;
    type?: string;
}

/**
 * Options for a new shape: Fabric props plus the sizes the catalog understands
 * (`radius` / `rx` / `ry` are legacy sizes, `textSize` the font size of a text shape).
 */
export type ShapeOptions = Partial<fabric.FabricObjectProps> & {
    width?: number;
    height?: number;
    radius?: number;
    rx?: number;
    ry?: number;
    textSize?: number;
    customType?: string;
    [key: string]: unknown;
};

export interface ShapeSlice {
    addShape: (shapeType: string, options?: ShapeOptions) => void;
    generateStarPoints: (
        numPoints: number,
        outerRadius: number,
        innerRadius: number,
    ) => { x: number; y: number }[];
    createArrowShape: (obj: {
        width?: number;
        stroke?: string;
        strokeWidth?: number;
        headLength?: number;
        headWidth?: number;
        left?: number;
        top?: number;
    }) => fabric.Object;

    /** text shapes */
    fitTextShape: (group: fabric.Object) => void;
    /** idempotent: wires text-shape + connector behaviour onto a canvas */
    installShapeBehavior: (canvas: fabric.Canvas) => void;

    /** connectors */
    activeConnector: Connector | null;
    addConnector: (mode?: ConnectorMode) => void;
    updateConnectorStyle: (patch: ConnectorStylePatch) => void;

    /** user-made shapes */
    customShapes: ShapeDef[];
    saveSelectionAsShape: (name: string, opts?: { text?: boolean }) => ShapeResult;
    saveCustomPath: (name: string, d: string, opts?: { text?: boolean }) => ShapeResult;
    removeCustomShape: (type: string) => void;
    normalizePathData: (d: string) => NormalizedPath | null;
    /** open / close the in-place text editor of a text shape */
    editShapeText: (group: fabric.Object) => void;
    closeShapeTextEditor: (commit?: boolean) => void;
}

export interface FabricObjectWithMaster extends fabric.Object {
    __master?: fabric.Object; // reference to the parent
    __instances?: fabric.Object[]; // clones linked to this master
}
