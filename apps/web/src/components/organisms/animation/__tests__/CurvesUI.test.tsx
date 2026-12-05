/**
 * Graph editor and curved motion paths (ROADMAP F4 item 9b): the timeline's Graph view, the Pose pane's Motion path
 * section and the path handles drawn over the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useStore } from '@store';
import { emptyAnimation } from '@/animation/engine';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { GraphEditor } from '../GraphEditor';
import { MotionPathHandles } from '../MotionPathHandles';
import { PoseTools } from '../PoseTools';
import { Timeline } from '../Timeline';

/* eslint-disable @typescript-eslint/no-explicit-any -- fake Fabric objects and partial store state */
function rect() {
    return {
        type: 'rect',
        left: 0,
        top: 0,
        scaleX: 1,
        scaleY: 1,
        angle: 0,
        skewX: 0,
        skewY: 0,
        opacity: 1,
        width: 10,
        height: 10,
        originX: 'left',
        originY: 'top',
        set(k: any, v?: any) {
            if (typeof k === 'string') (this as any)[k] = v;
            else Object.assign(this, k);
            return this;
        },
        setCoords() {},
        getRelativeCenterPoint(this: any) {
            return { x: this.left + 5, y: this.top + 5 };
        },
    };
}

let prevCanvas: any;
let target: any;
const st = () => useStore.getState();
const track = () => st().tracks[target.animId] as any;
const selection = () => ({
    count: 1,
    hasText: false,
    ids: [target.animId],
    key: 'k',
    label: 'Rect',
});

/** target: (0,0) @ 0 → (100,0) @ 1000 → (200,100) @ 2000, ease in-out cubic. */
function animate() {
    act(() => {
        st().addKeyframe(0);
        target.left = 100;
        st().addKeyframe(1000);
        target.left = 200;
        target.top = 100;
        st().addKeyframe(2000);
        st().seek(0);
    });
    for (const k of track().keyframes) k.easing = 'easeInOutCubic';
}

beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    prevCanvas = st().canvas;
    target = rect();
    const canvas: any = createFakeCanvas([target]);
    canvas.setActiveObject(target);
    useStore.setState({ canvas, timelineOpen: false, motionPath: false } as any);
    st().loadAnimationData(emptyAnimation());
});

afterEach(() => {
    cleanup();
    useStore.setState({ canvas: prevCanvas, timelineOpen: false, motionPath: false } as any);
    st().loadAnimationData(emptyAnimation());
    vi.unstubAllGlobals();
});

describe('Graph view', () => {
    it('the timeline switches between keys and graph', () => {
        animate();
        render(<Timeline selectedIds={[target.animId]} />);
        fireEvent.click(screen.getByRole('radio', { name: 'Graph' }));
        expect(screen.getByRole('group', { name: /^Graph of X for/ })).toBeTruthy();
        fireEvent.click(screen.getByRole('radio', { name: 'Keys' }));
        expect(screen.queryByRole('group', { name: /^Graph of/ })).toBeNull();
    });

    it('asks for an animated object when there is none', () => {
        render(<GraphEditor selectedIds={[]} />);
        expect(screen.getByText(/Select an animated object/)).toBeTruthy();
    });

    it('a selected key shows its curve handles; the curve buttons set that prop only', () => {
        animate();
        render(<GraphEditor selectedIds={[target.animId]} />);
        expect(screen.getByRole('button', { name: 'Auto' }).hasAttribute('disabled')).toBe(true);
        const keys = screen.getAllByRole('button', { name: /^X .* at / });
        expect(keys).toHaveLength(3);
        fireEvent.pointerDown(keys[1]);
        fireEvent.pointerUp(keys[1]);
        expect(screen.getAllByRole('button', { name: /^Curve handle/ })).toHaveLength(2);
        fireEvent.click(screen.getByRole('button', { name: 'Hold' }));
        const k1 = track().keyframes[1];
        expect(k1.curves).toEqual({ left: { easing: 'hold' } });
        expect(k1.easing).toBe('easeInOutCubic');
        fireEvent.click(screen.getByRole('button', { name: 'Key' }));
        expect(track().keyframes[1].curves).toBeUndefined();
    });

    it('arrow keys nudge a key: up / down the value, left / right a frame', () => {
        animate();
        render(<GraphEditor selectedIds={[target.animId]} />);
        const key = () => screen.getAllByRole('button', { name: /^X .* at / })[1];
        fireEvent.keyDown(key(), { key: 'ArrowUp' });
        expect(track().keyframes[1].props.left).toBeGreaterThan(100);
        fireEvent.keyDown(key(), { key: 'ArrowRight' });
        expect(track().keyframes[1].time).toBeCloseTo(1000 + 1000 / st().animFps, 0);
    });

    it('picks another prop', () => {
        animate();
        render(<GraphEditor selectedIds={[target.animId]} />);
        fireEvent.click(screen.getByRole('radio', { name: 'Y' }));
        expect(screen.getByRole('group', { name: /^Graph of Y for/ })).toBeTruthy();
    });
});

describe('Motion path section and board handles', () => {
    it('Smooth path curves the path (and shows it); Straight path undoes it; Orient turns it on', () => {
        animate();
        render(<PoseTools selection={selection()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Smooth path' }));
        expect(track().keyframes[1].path.out[0]).toBeCloseTo(200 / 6, 6);
        expect(st().motionPath).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Straight path' }));
        expect(track().keyframes.some((k: any) => k.path)).toBe(false);
        fireEvent.click(screen.getByRole('switch', { name: /Orient along path/ }));
        expect(track().orient).toBe(true);
    });

    it('handles show over the page while the timeline shows motion paths; dragging one bends the path', () => {
        animate();
        act(() => st().smoothMotionPath(target.animId));
        const { rerender } = render(<MotionPathHandles left={0} top={0} scale={1} />);
        expect(screen.queryByRole('group', { name: 'Motion path handles' })).toBeNull();
        act(() => useStore.setState({ timelineOpen: true, motionPath: true } as any));
        rerender(<MotionPathHandles left={0} top={0} scale={1} />);
        const handles = screen.getAllByRole('button', { name: /^Path handle/ });
        expect(handles).toHaveLength(4); // out of key 1, into and out of key 2, into key 3
        const outOf2 = screen.getByRole('button', { name: 'Path handle out of key 2' });
        // key 2's centre is (105, 5): drag its out handle to (105, -45), straight up
        fireEvent.pointerDown(outOf2, { clientX: 0, clientY: 0, pointerId: 1 });
        fireEvent.pointerMove(outOf2, { clientX: 105, clientY: -45, pointerId: 1 });
        fireEvent.pointerUp(outOf2, { pointerId: 1 });
        const p = track().keyframes[1].path;
        expect(p.out).toEqual([0, -50]);
        expect(p.in[0]).toBeCloseTo(0, 9); // the other side turns with it, keeping its length
        expect(p.in[1]).toBeCloseTo(Math.hypot(200 / 6, 100 / 6), 9);
    });
});
