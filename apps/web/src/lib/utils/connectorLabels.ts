/**
 * Labels on connectors ("Yes" / "No" on a flowchart arrow). A label is a normal text object tied to its connector by
 * id (`data.connectorId`, saved): it sits on the middle of the line and follows it. Type an empty label to remove it.
 */
import * as fabric from 'fabric';

import type { Connector, Pt } from './shapeConnectors.types';

type Label = fabric.IText & { customType?: string; name?: string; data?: { connectorId?: string } };

export const CONNECTOR_LABEL = 'connector-label';

export const isConnectorLabel = (o: fabric.FabricObject | null | undefined): o is Label =>
    (o as Label | undefined)?.customType === CONNECTOR_LABEL;

export const connectorLabelOf = (
    canvas: Pick<fabric.StaticCanvas, 'getObjects'> | undefined,
    conn: Connector,
): Label | undefined =>
    conn.shapeId
        ? canvas
              ?.getObjects()
              .filter(isConnectorLabel)
              .find((l) => l.data?.connectorId === conn.shapeId)
        : undefined;

/** The middle of the line by length; the arrowheads (the sub-paths after the first) do not count. */
export function connectorMiddle(path: fabric.Path['path']): Pt | null {
    const next = path.findIndex((c, i) => i > 0 && c[0] === 'M');
    const line = (next < 0 ? path : path.slice(0, next)) as fabric.Path['path'];
    const info = fabric.util.getPathSegmentsInfo(line);
    const length = info.at(-1)?.length ?? 0;
    if (!length) return null;
    const p = fabric.util.getPointOnPath(line, length / 2, info);
    return p ? { x: p.x, y: p.y } : null;
}

/** Runtime flags Fabric does not save: the label is placed by its connector, not by hand. */
const applyLabelDefaults = (label: Label) =>
    label.set({
        hasControls: false,
        lockMovementX: true,
        lockMovementY: true,
        hoverCursor: 'text',
    });

export function placeConnectorLabel(conn: Connector) {
    const label = connectorLabelOf(conn.canvas, conn);
    if (!label) return;
    // no length (two shapes on top of each other): the connector's own place
    const at = connectorMiddle(conn.path) ?? conn.getCenterPoint();
    label.setPositionByOrigin(new fabric.Point(at.x, at.y), 'center', 'center');
    label.setCoords();
}

/** Sets, changes or (with no words) removes the connector's label. */
export function setConnectorLabel(conn: Connector, words: string): Label | undefined {
    const canvas = conn.canvas;
    if (!canvas) return undefined;
    let label = connectorLabelOf(canvas, conn);
    if (!words.trim()) {
        if (label) canvas.remove(label);
        return undefined;
    }
    if (label) label.set({ text: words });
    else {
        conn.shapeId ??= crypto.randomUUID();
        const page = canvas.backgroundColor;
        label = new fabric.IText(words, {
            originX: 'center',
            originY: 'center',
            textAlign: 'center',
            fontFamily: 'Inter',
            fontSize: 14,
            fill: typeof conn.stroke === 'string' ? conn.stroke : '#111827',
            backgroundColor: typeof page === 'string' && page ? page : '#ffffff', // the line stays readable
        }) as Label;
        Object.assign(label, {
            customType: CONNECTOR_LABEL,
            name: 'Connector label',
            data: { connectorId: conn.shapeId },
        });
        applyLabelDefaults(label);
        canvas.add(label);
    }
    placeConnectorLabel(conn);
    canvas.requestRenderAll();
    return label;
}

const installed = new WeakSet<object>();

/** Once per canvas: loaded labels get their flags back, double-click a connector to type on it. */
export function installConnectorLabels(
    canvas: fabric.Canvas,
    isConnector: (o: fabric.FabricObject | undefined) => o is Connector,
    onCommit: () => void,
) {
    if (installed.has(canvas)) return;
    installed.add(canvas);

    canvas.on('object:added', ({ target }) => {
        if (!isConnectorLabel(target)) return;
        const twin = canvas
            .getObjects()
            .some(
                (o) =>
                    o !== target &&
                    isConnectorLabel(o) &&
                    o.data?.connectorId === target.data?.connectorId,
            );
        if (!twin) return void applyLabelDefaults(target);
        // a copy: the connector keeps its own label, the copy is plain text
        delete target.customType;
        delete target.data;
        target.set({ hasControls: true, lockMovementX: false, lockMovementY: false });
    });
    canvas.on('object:removed', ({ target }) => {
        if (!isConnector(target)) return;
        const label = connectorLabelOf(canvas, target);
        if (label) canvas.remove(label);
    });
    canvas.on('mouse:dblclick', ({ target }) => {
        if (!isConnector(target)) return;
        const label = connectorLabelOf(canvas, target) ?? setConnectorLabel(target, 'Label');
        if (!label) return;
        canvas.setActiveObject(label);
        label.enterEditing();
        label.selectAll();
    });
    canvas.on('text:editing:exited', ({ target }) => {
        if (!isConnectorLabel(target) || target.text?.trim()) return;
        canvas.remove(target);
        onCommit();
    });
}
