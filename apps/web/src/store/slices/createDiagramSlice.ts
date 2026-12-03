import type { Canvas, FabricObject } from 'fabric';
import { ActiveSelection, Point } from 'fabric';
import { arrangeNodes, type Direction } from '@/lib/diagramSpec/arrange';
import { isConnector, updateConnector, type PortName } from '@/lib/utils/shapeConnectors';
import { CATALOG_SHAPE, layoutDiagram, parseDiagramSpec } from '@/lib/diagramSpec/spec';
import type { SliceCreator } from '../types';

/**
 * Diagrams from a spec (PLATFORMS.md §10.3, 2026-12-01): `addDiagram` builds labelled shapes and connectors on the
 * open page through the shape slice's own actions (the same objects a user makes), as ONE undo step; the MCP server
 * in the desktop app calls it, as will in-app AI. `boardSummary` is the compact read side (types, boxes, text).
 */
export interface DiagramSlice {
    addDiagram: (spec: unknown) => Promise<{ nodes: number; edges: number; errors: string[] }>;
    /**
     * Lays out the shapes that connectors join (the selected ones when two or more are, else all), one undo step.
     * Locked shapes stay. False when no connector joins two shapes.
     */
    arrangeDiagram: (direction: Direction) => boolean;
    boardSummary: () => { page: string; width: number; height: number; objects: BoardItem[] };
}
export interface BoardItem {
    type: string;
    left: number;
    top: number;
    width: number;
    height: number;
    text?: string;
}

type Shape = FabricObject & {
    __text?: { set: (o: object) => void; text?: string };
    isTextShape?: boolean;
    text?: string;
    shapeId?: string;
};
type Peers = DiagramSlice & {
    canvas?: Canvas | null;
    currentPageId?: string | null;
    pages?: { id: string; name: string }[];
    addShape?: (type: string, options?: Record<string, unknown>) => void;
    addConnector?: (mode?: 'simple' | 'elbow' | 'smooth') => void;
    fitTextShape?: (shape: FabricObject) => void;
    pauseHistory?: () => void;
    resumeHistory?: () => void;
    saveState?: (immediate?: boolean) => void;
    persist?: () => void;
};

/** Sides an arrow leaves and enters by; one that leads back goes round the side, clear of the others. */
const PORTS: Record<Direction, { on: [PortName, PortName]; back: [PortName, PortName] }> = {
    down: { on: ['bottom', 'top'], back: ['right', 'right'] },
    right: { on: ['right', 'left'], back: ['bottom', 'bottom'] },
};

const EDGE_MODE = { straight: 'simple', elbow: 'elbow', curved: 'smooth' } as const;

export const createDiagramSlice: SliceCreator<DiagramSlice> = (_set, get) => {
    const peers = () => get() as Peers;
    return {
        addDiagram: async (raw) => {
            const p = peers();
            const canvas = p.canvas;
            const { spec, errors } = parseDiagramSpec(raw);
            if (!canvas || !p.addShape || spec.nodes.length === 0)
                return { nodes: 0, edges: 0, errors };
            const at = layoutDiagram(spec, canvas.getVpCenter());
            const made = new Map<string, Shape>();
            p.pauseHistory?.();
            try {
                for (const n of spec.nodes) {
                    const pos = at.get(n.id)!;
                    p.addShape(CATALOG_SHAPE[n.shape], {
                        left: pos.x,
                        top: pos.y,
                        width: n.width,
                        height: n.height,
                        ...(n.color ? { fill: n.color } : {}),
                    });
                    const shape = canvas.getActiveObject() as Shape | undefined;
                    if (!shape) continue;
                    if (shape.__text) {
                        shape.__text.set({ text: n.text });
                        p.fitTextShape?.(shape);
                    }
                    made.set(n.id, shape);
                }
                let edges = 0;
                for (const e of spec.edges) {
                    const a = made.get(e.from);
                    const b = made.get(e.to);
                    if (!a || !b) continue;
                    canvas.setActiveObject(new ActiveSelection([a, b], { canvas }));
                    p.addConnector?.(EDGE_MODE[e.style]);
                    edges += 1;
                }
                canvas.discardActiveObject();
                canvas.requestRenderAll();
                return { nodes: made.size, edges, errors };
            } finally {
                p.resumeHistory?.();
                p.saveState?.(true); // the whole diagram is one undo step
            }
        },

        arrangeDiagram: (direction) => {
            const p = peers();
            const canvas = p.canvas;
            if (!canvas) return false;
            const all = canvas.getObjects();
            const shapes = new Map(
                (all as Shape[]).flatMap((o) =>
                    o.shapeId && !isConnector(o) ? [[o.shapeId, o] as const] : [],
                ),
            );
            const picked = (canvas.getActiveObjects() as Shape[]).flatMap((o) =>
                o.shapeId && shapes.has(o.shapeId) ? [o.shapeId] : [],
            );
            const inScope = picked.length > 1 ? new Set(picked) : new Set(shapes.keys());
            const joins = all.filter(isConnector).flatMap((conn) => {
                const { from, to } = conn.connectorData ?? {};
                return from && to && inScope.has(from.id) && inScope.has(to.id)
                    ? [{ conn, from, to }]
                    : [];
            });
            if (!joins.length) return false;

            p.saveState?.(true); // an edit still waiting is its own undo step
            canvas.discardActiveObject(); // positions inside a multi-selection are relative to it
            const nodes = [...inScope].map((id) => {
                const b = shapes.get(id)!.getBoundingRect();
                const { width, height } = b;
                return { id, width, height, x: b.left + width / 2, y: b.top + height / 2 };
            });
            const at = arrangeNodes(
                nodes,
                joins.map((j) => ({ from: j.from.id, to: j.to.id })),
                direction,
            );
            for (const [id, pos] of at) {
                const shape = shapes.get(id)!;
                if (shape.lockMovementX || shape.lockMovementY) continue;
                shape.setPositionByOrigin(new Point(pos.x, pos.y), 'center', 'center');
                shape.setCoords();
            }
            const axis = direction === 'down' ? 'y' : 'x';
            for (const { conn, from, to } of joins) {
                const back = at.get(to.id)![axis] <= at.get(from.id)![axis];
                [from.port, to.port] = PORTS[direction][back ? 'back' : 'on'];
                if (conn.connectorData) conn.connectorData.bend = null;
                updateConnector(conn);
            }
            canvas.requestRenderAll();
            p.persist?.();
            p.saveState?.(true);
            return true;
        },

        boardSummary: () => {
            const p = peers();
            const canvas = p.canvas;
            const page = p.pages?.find((x) => x.id === p.currentPageId)?.name ?? 'Page';
            if (!canvas) return { page, width: 0, height: 0, objects: [] };
            const objects = canvas
                .getObjects()
                .filter((o) => !o.excludeFromExport)
                .slice(0, 500)
                .map((o): BoardItem => {
                    const b = o.getBoundingRect();
                    const s = o as Shape;
                    const text =
                        s.__text?.text ?? (typeof s.text === 'string' ? s.text : undefined);
                    return {
                        type: s.isTextShape ? 'text-shape' : (o.type ?? 'object'),
                        left: Math.round(b.left),
                        top: Math.round(b.top),
                        width: Math.round(b.width),
                        height: Math.round(b.height),
                        ...(text ? { text: text.slice(0, 200) } : {}),
                    };
                });
            return { page, width: canvas.getWidth(), height: canvas.getHeight(), objects };
        },
    };
};
