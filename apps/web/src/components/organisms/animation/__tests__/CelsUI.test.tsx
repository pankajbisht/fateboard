/**
 * Frame-by-frame animation UI (ROADMAP F4 item 9c): the Cels pane, the exposure strip in the timeline and the
 * onion skin v2 settings, on the real store with a Fabric canvas bound to the page layers.
 */
import * as fabric from 'fabric';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useStore } from '@store';
import { emptyAnimation } from '@/animation/engine';
import type { DocLayer } from '@/lib/canvas/docLayers';
import { CelLanes } from '../CelLanes';
import { CelTools } from '../CelTools';
import { ViewSettings } from '../ViewSettings';

const st = () => useStore.getState();
const cels = () => st().pageLayers.find((l) => l.id === st().activeLayerId)?.cels ?? [];
let canvas: fabric.Canvas;
let unbind: () => void;
let prev: ReturnType<typeof st>['canvas'];

beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    prev = st().canvas;
    canvas = new fabric.Canvas(document.createElement('canvas'), { renderOnAddRemove: false });
    useStore.setState({ canvas } as never);
    unbind = st().bindPageLayers(canvas);
    st().loadAnimationData({ ...emptyAnimation(), fps: 25 });
    st().seek(0);
});

afterEach(() => {
    cleanup();
    unbind();
    canvas.dispose();
    useStore.setState({ canvas: prev } as never);
    st().loadAnimationData(emptyAnimation());
    st().setOnionSkin({ on: false, mode: 'frames', outline: false });
    st().setLightTable(false);
    st().setCelHold(2);
    vi.unstubAllGlobals();
});

describe('Cels pane', () => {
    it('makes the active layer frame by frame, then adds, steps through and deletes drawings', async () => {
        canvas.add(new fabric.Rect({ width: 10, height: 10 }));
        render(<CelTools />);
        fireEvent.click(screen.getByRole('button', { name: 'Make “Layer 1” frame by frame' }));
        expect(cels()).toHaveLength(1);
        expect(screen.getByText(/Drawing 1 of 1 at the playhead/)).toBeTruthy();

        await act(() => fireEvent.click(screen.getByRole('button', { name: 'New drawing' })));
        expect(cels().map((c) => c.time)).toEqual([0, 80]); // on 2s at 25 fps
        expect(st().currentTime).toBe(80);
        expect(screen.getByText(/Drawing 2 of 2/)).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Previous drawing' }));
        expect(st().currentTime).toBe(0);
        fireEvent.click(screen.getByRole('button', { name: 'Next drawing' }));
        expect(st().currentTime).toBe(80);

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
        expect(cels()).toHaveLength(1);
    });

    it('timing: new drawings hold the frames picked; Apply sets every drawing', async () => {
        render(<CelTools />);
        fireEvent.click(screen.getByRole('button', { name: /frame by frame/ }));
        fireEvent.click(screen.getByRole('radio', { name: 'On 3s' }));
        expect(st().celHold).toBe(3);
        await act(() => fireEvent.click(screen.getByRole('button', { name: 'New drawing' })));
        await act(() => fireEvent.click(screen.getByRole('button', { name: 'New drawing' })));
        expect(cels().map((c) => c.time)).toEqual([0, 120, 240]);
        fireEvent.click(screen.getByRole('radio', { name: 'On 1s' }));
        fireEvent.click(screen.getByRole('button', { name: 'Apply to every drawing' }));
        expect(cels().map((c) => c.time)).toEqual([0, 40, 80]);
    });

    it('drawing aids switch the onion skin and the light table', () => {
        render(<CelTools />);
        fireEvent.click(screen.getByRole('button', { name: /frame by frame/ }));
        fireEvent.click(screen.getByRole('switch', { name: 'Light table' }));
        expect(st().lightTable).toBe(true);
        fireEvent.click(screen.getByRole('switch', { name: 'Onion skin' }));
        expect(st().onionSkin.on).toBe(true);
    });
});

describe('exposure strip', () => {
    const setup = async () => {
        st().makeCelLayer();
        canvas.add(new fabric.Rect({ width: 10, height: 10 })); // on drawing 1
        st().seek(200);
        await st().addCel('blank');
        render(<CelLanes pps={1000} />);
        return within(screen.getByRole('group', { name: 'Drawings' }));
    };

    it('shows nothing without frame-by-frame layers', () => {
        render(<CelLanes pps={100} />);
        expect(screen.queryByRole('group', { name: 'Drawings' })).toBeNull();
    });

    it('a block per drawing (blank ones marked); clicking one shows it', async () => {
        const strip = await setup();
        const one = strip.getByRole('button', { name: /^Drawing 1, 0.00 s, 5 frames/ });
        const two = strip.getByRole('button', { name: /^Drawing 2 \(blank\), 0.20 s, to the end/ });
        expect(two.getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(one);
        expect(st().currentTime).toBe(0);
        expect(one.getAttribute('aria-pressed')).toBe('true');
    });

    it('the end handle holds a drawing longer: arrows by a frame, or drag', async () => {
        const strip = await setup();
        const handle = strip.getByRole('slider', { name: 'Length of drawing 1' });
        fireEvent.keyDown(handle, { key: 'ArrowRight' });
        expect(cels().map((c) => c.time)).toEqual([0, 240]);
        // 1000 px per s at 25 fps: 40 px a frame; drag 3 frames back
        fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 });
        fireEvent.pointerMove(handle, { clientX: 380, pointerId: 1 });
        expect(cels().map((c) => c.time)).toEqual([0, 240]); // a preview until the drop
        fireEvent.pointerUp(handle, { clientX: 380, pointerId: 1 });
        expect(cels().map((c) => c.time)).toEqual([0, 120]);
    });

    it('New drawing on the row adds one on that layer', async () => {
        const strip = await setup();
        st().seek(400);
        const layer = st().pageLayers.find((l) => l.cels) as DocLayer;
        await act(() =>
            fireEvent.click(strip.getByRole('button', { name: `New drawing on ${layer.name}` })),
        );
        expect(cels().map((c) => c.time)).toEqual([0, 200, 400]);
    });
});

describe('onion skin v2 settings', () => {
    it('ghosts at keys and drawings, outlines, own colours; light table', () => {
        render(<ViewSettings />);
        fireEvent.click(screen.getByRole('radio', { name: 'Keys and drawings' }));
        expect(st().onionSkin.mode).toBe('keys');
        expect(screen.getByRole('slider', { name: 'Frames apart' }).hasAttribute('disabled')).toBe(
            true,
        );
        fireEvent.click(screen.getByRole('switch', { name: 'Outlines only' }));
        expect(st().onionSkin.outline).toBe(true);
        const before = screen.getByRole('group', { name: 'Ghost colour before the playhead' });
        fireEvent.click(within(before).getByRole('button', { name: 'Blue' }));
        expect(st().onionSkin.before).toBe('#2563eb');
        expect(
            within(before).getByRole('button', { name: 'Blue' }).getAttribute('aria-pressed'),
        ).toBe('true');
        fireEvent.click(screen.getByRole('switch', { name: 'Light table' }));
        expect(st().lightTable).toBe(true);
    });
});
