/** Types of the shape-library connectors (see shapeConnectors.ts). */
import type * as fabric from 'fabric';

export type ConnectorMode = 'simple' | 'elbow' | 'smooth';
export type ArrowMode = 'none' | 'end' | 'both';
export type PortName = 'top' | 'right' | 'bottom' | 'left';

export interface Pt {
    x: number;
    y: number;
}

export interface Attach {
    id: string;
    port: PortName;
}

export interface ConnectorData {
    mode: ConnectorMode;
    start: Pt;
    end: Pt;
    from: Attach | null;
    to: Attach | null;
    /** simple mode: offset of the curve's midpoint from the straight midpoint */
    bend: Pt | null;
    arrow: ArrowMode;
}

export interface ConnectorStylePatch {
    mode?: ConnectorMode;
    arrow?: ArrowMode;
    dashed?: boolean;
    stroke?: string;
    strokeWidth?: number;
    /** words on the middle of the line; empty removes them (connectorLabels.ts) */
    label?: string;
}

export interface ConnectorHooks {
    /** the selected connector changed (null = none) */
    onActive?: (connector: Connector | null) => void;
    /** something changed that should be saved (persist + undo state) */
    onCommit?: () => void;
}

/** A board object as this module reads it (custom props set by the shape library). */
export type Obj = fabric.FabricObject & {
    customType?: string;
    shapeId?: string;
    isTextShape?: boolean;
};

/** A connector: one fabric.Path whose `d` is rebuilt from `connectorData`. */
export type Connector = fabric.Path & {
    customType?: string;
    shapeId?: string;
    connectorData?: ConnectorData;
};

export type HandleRole = 'start' | 'end' | 'bend';

/** Helper circle on a connector end or bend point (excludeFromExport). */
export type Handle = fabric.Circle & {
    customType: 'connector-handle';
    __conn?: Connector;
    __role: HandleRole;
};

export interface Port {
    name: PortName;
    pt: Pt;
    dir: Pt;
}
