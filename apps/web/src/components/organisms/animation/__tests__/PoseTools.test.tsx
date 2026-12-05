/**
 * Pose-to-pose tools (owner request 2026-12-04): the dock's Pose pane, the keyframe role in the Keyframe pane,
 * the Stepped switch in the timeline bar and the panel shortcuts B, T and Shift+K.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useStore } from '@store';
import { emptyAnimation } from '@/animation/engine';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { keyCommand } from '../animation.logic';
import { KeyframeInspector } from '../KeyframeInspector';
import { PoseTools } from '../PoseTools';
import { TimelineToolbar } from '../TimelineToolbar';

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
    };
}

let prevCanvas: any;
let canvas: any;
let target: any;
const st = () => useStore.getState();
const keys = () => (Object.values(st().tracks)[0] as any)?.keyframes ?? [];
const selection = () => ({
    count: 1,
    hasText: false,
    ids: target.animId ? [target.animId] : [],
    key: 'k',
    label: 'Rect',
});

/** target keyed left 0 @ 0 → 100 @ 1000, selected on the canvas. */
function animate() {
    act(() => {
        st().addKeyframe(0);
        target.left = 100;
        st().addKeyframe(1000);
        st().seek(0);
    });
}

beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    prevCanvas = st().canvas;
    target = rect();
    canvas = createFakeCanvas([target]);
    canvas.setActiveObject(target);
    useStore.setState({ canvas, steppedPreview: false } as any);
    st().loadAnimationData(emptyAnimation());
});

afterEach(() => {
    cleanup();
    useStore.setState({ canvas: prevCanvas, steppedPreview: false } as any);
    st().loadAnimationData(emptyAnimation());
    vi.unstubAllGlobals();
});

describe('Pose pane', () => {
    it('needs an animated object for Key all and breakdowns', () => {
        render(<PoseTools selection={selection()} />);
        expect(
            screen.getByRole('button', { name: 'Key all animated' }).hasAttribute('disabled'),
        ).toBe(true);
        expect(screen.getByRole('button', { name: 'Add breakdown' }).hasAttribute('disabled')).toBe(
            true,
        );
    });

    it('Stepped preview switches the blocking view', () => {
        render(<PoseTools selection={selection()} />);
        fireEvent.click(screen.getByRole('switch', { name: /Stepped preview/ }));
        expect(st().steppedPreview).toBe(true);
    });

    it('Key all keys the pose at the playhead', () => {
        animate();
        act(() => st().seek(400));
        render(<PoseTools selection={selection()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Key all animated' }));
        expect(keys().map((k: any) => k.time)).toEqual([0, 400, 1000]);
    });

    it('Add breakdown, then the slider re-blends that key', () => {
        animate();
        act(() => st().seek(500));
        render(<PoseTools selection={selection()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Add breakdown' }));
        expect(keys()[1]).toMatchObject({ time: 500, kind: 'breakdown' });
        expect(keys()[1].props.left).toBeCloseTo(50, 6);
        fireEvent.change(screen.getByRole('slider', { name: 'Breakdown favours' }), {
            target: { value: '80' },
        });
        expect(keys()).toHaveLength(3);
        expect(keys()[1].props.left).toBeCloseTo(80, 6);
    });

    it('Retime needs selected keyframes; Repeat sets the cycle of the selected object', () => {
        animate();
        render(<PoseTools selection={selection()} />);
        expect(
            screen.getByRole('button', { name: 'Retime selected' }).hasAttribute('disabled'),
        ).toBe(true);
        fireEvent.click(screen.getByRole('combobox', { name: 'Repeat' }));
        fireEvent.click(screen.getByRole('option', { name: 'Ping-pong (back and forth)' }));
        expect((Object.values(st().tracks)[0] as any).cycle).toBe('pingpong');
    });

    it('Insert pushes later keys by the frames given', () => {
        animate();
        act(() => st().seek(500));
        render(<PoseTools selection={selection()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
        expect(keys()[1].time).toBe(1000 + Math.round((6 * 1000) / st().animFps));
    });
});

describe('Keyframe role and the Stepped switch', () => {
    it('the Keyframe pane marks the selected key as a breakdown', () => {
        animate();
        act(() => st().selectKeyframe({ objectId: target.animId, keyframeId: keys()[0].id }));
        render(<KeyframeInspector />);
        fireEvent.click(screen.getByRole('radio', { name: 'Breakdown' }));
        expect(keys()[0].kind).toBe('breakdown');
    });

    it('the timeline bar has a Stepped preview switch', () => {
        render(<TimelineToolbar canAdd />);
        const btn = screen.getByRole('button', { name: 'Stepped preview' });
        fireEvent.click(btn);
        expect(st().steppedPreview).toBe(true);
        expect(btn.getAttribute('aria-pressed')).toBe('true');
    });
});

describe('pose shortcuts (timeline focused)', () => {
    const press = (key: string, shiftKey = false) =>
        keyCommand({
            key,
            code: `Key${key.toUpperCase()}`,
            shiftKey,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
        });

    it('B = breakdown, T = stepped, Shift+K = key all, K stays keyframe', () => {
        expect(press('b')).toBe('breakdown');
        expect(press('t')).toBe('stepped');
        expect(press('K', true)).toBe('key-all');
        expect(press('k')).toBe('keyframe');
        expect(press('L', true)).toBe('loop');
    });
});
