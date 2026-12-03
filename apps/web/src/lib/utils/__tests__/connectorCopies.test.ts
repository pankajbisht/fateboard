/** BUG-294: copied connectors attached to the original shapes, and shared their data object with the original. */
import { Group, Path, Rect, type FabricObject } from 'fabric';
import { describe, expect, it } from 'vitest';
import { trackConnectorCopies } from '../connectorCopies';

/* eslint-disable @typescript-eslint/no-explicit-any -- custom props on Fabric objects */
const shape = (shapeId: string): any => Object.assign(new Rect(), { shapeId });
const connector = (from: string | null, to: string | null): any =>
    Object.assign(new Path('M 0 0 L 10 0'), {
        shapeId: 'conn',
        connectorData: {
            mode: 'simple',
            start: { x: 0, y: 0 },
            end: { x: 10, y: 0 },
            from: from && { id: from, port: 'right' },
            to: to && { id: to, port: 'left' },
            bend: null,
            arrow: 'end',
        },
    });
/** What `freshMeta` does to a clone (createLayersSlice). */
const fresh = (list: FabricObject[]) =>
    list.forEach((o: any) => {
        o.shapeId &&= `${o.shapeId}-copy`;
        fresh(o._objects ?? []);
    });

describe('copies of connectors', () => {
    it('join the copied shapes, keep an end whose shape was not copied, and take their label along', () => {
        const [a, conn] = [shape('a'), connector('a', 'b')];
        const label: any = Object.assign(new Rect(), { data: { connectorId: 'conn' } });
        const original = conn.connectorData;
        const relink = trackConnectorCopies([a, conn, label]);
        fresh([a, conn, label]);
        relink({ x: 5, y: 7 });
        expect(conn.connectorData.from.id).toBe('a-copy');
        expect(conn.connectorData.to.id).toBe('b');
        expect(conn.connectorData.end).toEqual({ x: 15, y: 7 });
        expect(label.data.connectorId).toBe('conn-copy');
        expect(original.from.id).toBe('a'); // the original's own data is untouched
        expect(original.end).toEqual({ x: 10, y: 0 });
    });

    it('also inside a group', () => {
        const [a, conn] = [shape('a'), connector('a', null)];
        const group = new Group([a, conn]);
        const relink = trackConnectorCopies([group]);
        fresh([group]);
        relink();
        expect(conn.connectorData.from.id).toBe('a-copy');
    });
});
