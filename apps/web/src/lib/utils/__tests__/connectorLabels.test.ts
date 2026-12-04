/** Connector labels: on the middle of the line, following it, removed with it. Real Fabric objects, fake canvas. */
import { Path, type FabricObject } from 'fabric';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeCanvas } from '@/test/fakeCanvas';
import {
    connectorLabelOf,
    connectorMiddle,
    installConnectorLabels,
    setConnectorLabel,
} from '../connectorLabels';
import type { Connector } from '../shapeConnectors.types';

const isConnector = (o: FabricObject | undefined): o is Connector =>
    (o as Connector | undefined)?.customType === 'connector';

const setup = () => {
    const canvas = createFakeCanvas();
    const conn = new Path('M 0 0 L 100 0 M 100 0 L 90 -5') as Connector; // the line, then its arrowhead
    Object.assign(conn, { customType: 'connector', shapeId: 'c1', canvas });
    canvas.add(conn);
    installConnectorLabels(canvas as never, isConnector, vi.fn());
    return { canvas, conn };
};

describe('connector labels', () => {
    beforeEach(() => vi.restoreAllMocks());

    it('the middle is halfway along the line, whatever the arrowhead adds', () => {
        expect(connectorMiddle(new Path('M 0 0 L 100 0 M 100 0 L 40 40').path)).toEqual({
            x: 50,
            y: 0,
        });
        expect(connectorMiddle(new Path('M 5 5 L 5 5').path)).toBeNull();
    });

    it('is created on the line, changed in place and removed when emptied', () => {
        const { canvas, conn } = setup();
        const label = setConnectorLabel(conn, 'Yes')!;
        expect(label.getCenterPoint().x).toBeCloseTo(50);
        expect(label.lockMovementX).toBe(true);
        expect(setConnectorLabel(conn, 'No')).toBe(label);
        expect(label.text).toBe('No');
        setConnectorLabel(conn, '  ');
        expect(canvas.getObjects()).toEqual([conn]);
    });

    it('sits on a connector without length (two shapes on top of each other), not in the page corner', () => {
        const { conn } = setup();
        conn._setPath('M 300 200 L 300 200', true);
        const label = setConnectorLabel(conn, 'Yes')!;
        expect(label.getCenterPoint()).toMatchObject(conn.getCenterPoint());
        expect(label.getCenterPoint().x).toBeCloseTo(300);
    });

    it('goes away with its connector', () => {
        const { canvas, conn } = setup();
        setConnectorLabel(conn, 'Yes');
        canvas.remove(conn);
        expect(canvas.getObjects()).toEqual([]);
    });

    it('a copied label becomes plain text: the connector keeps its own', async () => {
        const { canvas, conn } = setup();
        const label = setConnectorLabel(conn, 'Yes')!;
        const copy = await label.clone(['customType', 'data']);
        canvas.add(copy);
        expect(connectorLabelOf(canvas as never, conn)).toBe(label);
        expect((copy as typeof label).customType).toBeUndefined();
        expect(copy.lockMovementX).toBe(false);
    });
});
