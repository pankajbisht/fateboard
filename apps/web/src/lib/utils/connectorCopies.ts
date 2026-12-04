/**
 * Copies of a diagram: a copied connector joins the copied shapes, and a copied label sits on the copied connector. An
 * end whose shape was not copied stays attached to the original.
 */
import type { FabricObject } from 'fabric';
import type { ConnectorData } from './shapeConnectors.types';

type Copy = FabricObject & {
    shapeId?: string;
    connectorData?: ConnectorData;
    data?: { connectorId?: string };
};

/** The objects and everything inside their groups. */
const flat = (list: readonly FabricObject[]): Copy[] =>
    list.flatMap((o) => [
        o as Copy,
        ...flat((o as FabricObject & { _objects?: FabricObject[] })._objects ?? []),
    ]);

/**
 * Call with fresh clones that still carry the ids of their originals; call the result once they have their own. The
 * data is copied too: a clone shares the object with its original, so moving one used to change the other. `shift` =
 * how far the copies were placed from the originals (free ends move along).
 */
export function trackConnectorCopies(clones: readonly FabricObject[]) {
    const before = flat(clones).map((o) => [o, o.shapeId] as const);
    return (shift = { x: 0, y: 0 }): void => {
        const ids = new Map(
            before.flatMap(([o, id]) => (id && o.shapeId ? [[id, o.shapeId]] : [])),
        );
        for (const [o] of before) {
            if (o.connectorData) {
                const d = (o.connectorData = structuredClone(o.connectorData));
                for (const end of [d.from, d.to]) if (end) end.id = ids.get(end.id) ?? end.id;
                for (const p of [d.start, d.end]) {
                    p.x += shift.x;
                    p.y += shift.y;
                }
            }
            const connector = o.data?.connectorId && ids.get(o.data.connectorId);
            if (connector) o.data = { ...o.data, connectorId: connector };
        }
    };
}
