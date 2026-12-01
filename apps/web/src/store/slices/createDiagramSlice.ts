import type { Canvas, FabricObject } from 'fabric';
import { ActiveSelection } from 'fabric';
import { CATALOG_SHAPE, layoutDiagram, parseDiagramSpec } from '@/lib/diagramSpec/spec';
import type { SliceCreator } from '../types';

/**
 * Diagrams from a spec (PLATFORMS.md §10.3, 2026-12-01): `addDiagram` builds labelled shapes and connectors on the
 * open page through the shape slice's own actions (the same objects a user makes), as ONE undo step; the MCP server
 * in the desktop app calls it, as will in-app AI. `boardSummary` is the compact read side (types, boxes, text).
 */
export interface DiagramSlice {
    addDiagram: (spec: unknown) => Promise<{ nodes: number; edges: number; errors: string[] }>;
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
