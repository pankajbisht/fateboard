import { describe, expect, it, vi } from 'vitest';

// the selection that joins two shapes for a connector: a plain holder here (no Fabric layout)
vi.mock('fabric', async (orig) => ({
    ...(await orig<typeof import('fabric')>()),
    ActiveSelection: class {
        objects: unknown[];
        constructor(objects: unknown[]) {
            this.objects = objects;
        }
    },
}));
import { createHarness } from '@/test/sliceHarness';
import { createDiagramSlice } from '../createDiagramSlice';

/** Peers that act like the shape slice: addShape puts a text shape on the canvas and selects it. */
function setup() {
    const objects: Record<string, unknown>[] = [];
    let active: unknown = null;
    const canvas = {
        getVpCenter: () => ({ x: 500, y: 400 }),
        getWidth: () => 1000,
        getHeight: () => 800,
        getObjects: () => objects,
        getActiveObject: () => active,
        setActiveObject: (o: unknown) => (active = o),
        discardActiveObject: () => (active = null),
        requestRenderAll: () => {},
    };
    const peers = {
        canvas,
        pages: [{ id: 'p1', name: 'Page 1' }],
        currentPageId: 'p1',
        addShape: vi.fn((type: string, o: Record<string, number>) => {
            const text = { text: '', set: (v: { text: string }) => Object.assign(text, v) };
            const shape = {
                type,
                isTextShape: true,
                __text: text,
                getBoundingRect: () => ({
                    left: o.left,
                    top: o.top,
                    width: o.width,
                    height: o.height,
                }),
            };
            objects.push(shape);
            active = shape;
        }),
        addConnector: vi.fn(() =>
            objects.push({
                type: 'path',
                getBoundingRect: () => ({ left: 0, top: 0, width: 1, height: 1 }),
            }),
        ),
        fitTextShape: vi.fn(),
        pauseHistory: vi.fn(),
        resumeHistory: vi.fn(),
        saveState: vi.fn(),
    };
    return { h: createHarness([createDiagramSlice as never], peers), peers };
}

describe('diagrams from a spec (PLATFORMS §10.3)', () => {
    it('builds labelled shapes and connectors as one undo step', async () => {
        const { h, peers } = setup();
        const r = await h.get().addDiagram({
            nodes: [
                { id: 'a', text: 'Start' },
                { id: 'b', text: 'Check', shape: 'diamond' },
            ],
            edges: [{ from: 'a', to: 'b' }],
        });
        expect(r).toEqual({ nodes: 2, edges: 1, errors: [] });
        expect(peers.addShape.mock.calls.map(([t]) => t)).toEqual(['text-rounded', 'text-diamond']);
        expect(peers.addConnector).toHaveBeenCalledWith('elbow');
        expect(peers.pauseHistory).toHaveBeenCalledTimes(1);
        expect(peers.resumeHistory).toHaveBeenCalledTimes(1);
        expect(peers.saveState).toHaveBeenCalledWith(true);
    });

    it('reads the board back compactly', async () => {
        const { h } = setup();
        await h.get().addDiagram({ nodes: [{ id: 'a', text: 'Start' }] });
        const s = h.get().boardSummary();
        expect(s.page).toBe('Page 1');
        expect(s.objects).toEqual([
            { type: 'text-shape', left: 500, top: 400, width: 160, height: 70, text: 'Start' },
        ]);
    });

    it('an empty spec adds nothing', async () => {
        const { h, peers } = setup();
        expect((await h.get().addDiagram({})).nodes).toBe(0);
        expect(peers.addShape).not.toHaveBeenCalled();
    });
});
