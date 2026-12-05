/**
 * BUG-160 (decision Q13, owner 2026-12-05): opening a project, a board or an SVG from disk keeps only images that
 * travel with the file or come from this site; the rest is left out before anything is fetched, and a toast says
 * how many.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- the store and canvas are test doubles */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '@/store';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { importFile } from '..';

const original = useStore.getState();
afterEach(() => {
    useStore.setState({
        canvas: original.canvas,
        importProject: original.importProject,
        importJSON: original.importJSON,
        showToast: original.showToast,
    } as any);
    vi.restoreAllMocks();
});

const REMOTE = 'https://tracker.example/pixel.png';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const file = (name: string, body: unknown, type = 'application/json') =>
    new File([typeof body === 'string' ? body : JSON.stringify(body)], name, { type });
const setup = (extra: Record<string, unknown> = {}) => {
    const canvas = createFakeCanvas() as any;
    const showToast = vi.fn();
    useStore.setState({ canvas, showToast, ...extra } as any);
    return { canvas, showToast };
};

describe('opening a file keeps only local images (BUG-160)', () => {
    it('a project: remote images are left out before the pages load, and the toast counts them', async () => {
        const importProject = vi.fn(async (_text: string) => true);
        const { canvas, showToast } = setup({ importProject });
        const project = {
            app: 'fateboard',
            version: 1,
            pages: [
                {
                    id: 'p1',
                    canvasJSON: {
                        objects: [
                            { type: 'Image', src: PNG },
                            { type: 'Image', src: REMOTE },
                            { type: 'Image', src: `${REMOTE}?2` },
                        ],
                    },
                },
            ],
        };
        await importFile(canvas, file('shared.fateboard', project));
        const opened = JSON.parse(importProject.mock.calls[0][0]);
        expect(opened.pages[0].canvasJSON.objects).toEqual([{ type: 'Image', src: PNG }]);
        expect(showToast).toHaveBeenCalledWith({
            message: expect.stringMatching(
                /^2 images that load from another site were left out of "shared.fateboard"/,
            ),
        });
    });

    it('a clean project opens as it was, without a toast', async () => {
        const importProject = vi.fn(async (_text: string) => true);
        const { canvas, showToast } = setup({ importProject });
        const project = { app: 'fateboard', pages: [{ id: 'p1', canvasJSON: { objects: [] } }] };
        await importFile(canvas, file('mine.fateboard', project));
        expect(importProject).toHaveBeenCalledWith(JSON.stringify(project));
        expect(showToast).not.toHaveBeenCalled();
    });

    it('an older single board: its remote background image is dropped', async () => {
        const importJSON = vi.fn(async () => true);
        const { canvas, showToast } = setup({ importJSON });
        await importFile(
            canvas,
            file('old.json', { objects: [], backgroundImage: { type: 'Image', src: REMOTE } }),
        );
        expect(importJSON).toHaveBeenCalledWith(
            { objects: [], backgroundImage: null },
            { undoable: true },
        );
        expect(showToast.mock.calls[0][0].message).toMatch(
            /^1 image that loads from another site was/,
        );
    });

    it('an SVG: the remote <image> never reaches Fabric; the drawing still opens', async () => {
        const { canvas, showToast } = setup();
        const svg =
            '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40">' +
            `<image href="${REMOTE}" width="10" height="10"/><rect width="20" height="20" fill="red"/></svg>`;
        const fetched = vi.spyOn(globalThis, 'fetch');
        await importFile(canvas, file('logo.svg', svg, 'image/svg+xml'));
        expect(canvas.getObjects()).toHaveLength(1);
        expect(JSON.stringify(canvas.getObjects()[0].toObject())).not.toContain('tracker.example');
        expect(fetched).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledTimes(1);
    });
});
