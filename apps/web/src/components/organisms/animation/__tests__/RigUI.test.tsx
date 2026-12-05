/**
 * Cut-out rig UI (ROADMAP F4 item 9d): the Rig and Poses sections of the Pose pane and the bones over the board,
 * on the real store with a Fabric canvas.
 */
import * as fabric from 'fabric';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useStore } from '@store';
import { emptyAnimation } from '@/animation/engine';
import { rigOf } from '@/animation/rig/rigModel';
import { RigOverlay } from '../RigOverlay';
import { RigTools } from '../RigTools';
import type { AnimSelection } from '../useAnimationCanvas';

const st = () => useStore.getState();
let canvas: fabric.Canvas;
let prev: ReturnType<typeof st>['canvas'];
const one: AnimSelection = { count: 1, hasText: false, ids: [], key: 'x', label: 'Rect' };
const none: AnimSelection = { count: 0, hasText: false, ids: [], key: '', label: '' };

const rect = (left: number, name: string) => {
    const r = new fabric.Rect({ left, top: 0, width: 100, height: 20 });
    r.set('name' as keyof fabric.Rect, name as never);
    canvas.add(r);
    return r;
};
const pick = (combo: string, option: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: combo }));
    fireEvent.click(screen.getByRole('option', { name: option }));
};

beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    prev = st().canvas;
    canvas = new fabric.Canvas(document.createElement('canvas'), { renderOnAddRemove: false });
    useStore.setState({ canvas } as never);
    st().loadAnimationData(emptyAnimation());
});

afterEach(() => {
    cleanup();
    canvas.dispose();
    useStore.setState({ canvas: prev, timelineOpen: false, showBones: true } as never);
    vi.unstubAllGlobals();
});

describe('Rig section', () => {
    it('asks for one object; hangs the selected one from another; pins it; resets its joint', () => {
        const arm = rect(50, 'Arm');
        const hand = rect(150, 'Hand');
        const { rerender } = render(<RigTools selection={none} />);
        expect(screen.getByText('Select one object to make it a bone.')).toBeTruthy();

        canvas.setActiveObject(hand);
        rerender(<RigTools selection={one} />);
        pick('Hangs from', 'Arm');
        expect(rigOf(hand)).toMatchObject({ pivot: [-50, 0] });
        expect(rigOf(hand)!.parent).toBe((arm as unknown as { animId: string }).animId);

        fireEvent.click(screen.getByRole('switch', { name: 'Pinned' }));
        expect(rigOf(hand)!.pinned).toBe(true);
        st().setBonePivot([5, 5]);
        fireEvent.click(screen.getByRole('button', { name: 'Reset joint' }));
        expect(rigOf(hand)!.pivot).toEqual([-50, 0]);

        pick('Hangs from', 'Nothing');
        expect(rigOf(hand)!.parent).toBeUndefined();
    });

    it('does not offer what would make a loop', () => {
        const arm = rect(50, 'Arm');
        const hand = rect(150, 'Hand');
        canvas.setActiveObject(hand);
        render(<RigTools selection={one} />);
        pick('Hangs from', 'Arm');
        act(() => {
            canvas.setActiveObject(arm);
        });
        cleanup();
        render(<RigTools selection={one} />);
        fireEvent.click(screen.getByRole('combobox', { name: 'Hangs from' }));
        expect(screen.queryByRole('option', { name: 'Hand' })).toBeNull();
    });
});

describe('Poses section', () => {
    it('saves a named pose once the page has bones, keys it, mirrors it, deletes it', () => {
        const arm = rect(50, 'Arm');
        const hand = rect(150, 'Hand');
        render(<RigTools selection={none} />);
        const save = screen.getByRole('button', { name: 'Save pose' });
        expect(save.hasAttribute('disabled')).toBe(true);

        Object.assign(arm, { animId: 'arm' });
        canvas.setActiveObject(hand);
        act(() => void st().hangBone('arm'));
        expect(save.hasAttribute('disabled')).toBe(false);
        fireEvent.change(screen.getByRole('textbox', { name: 'Pose name' }), {
            target: { value: 'Wave' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Save pose' }));
        const list = screen.getByRole('list', { name: 'Saved poses' });
        expect(within(list).getByText('Wave')).toBeTruthy();
        expect((screen.getByRole('textbox', { name: 'Pose name' }) as HTMLInputElement).value).toBe(
            '',
        );

        act(() => st().seek(0));
        fireEvent.click(within(list).getByRole('button', { name: 'Key Wave' }));
        expect(Object.keys(st().tracks)).toHaveLength(2);
        fireEvent.click(within(list).getByRole('button', { name: 'Key Wave mirrored' }));
        fireEvent.click(within(list).getByRole('button', { name: 'Delete Wave' }));
        expect(screen.queryByRole('list', { name: 'Saved poses' })).toBeNull();
    });
});

describe('bones over the board', () => {
    const setup = () => {
        const arm = rect(50, 'Arm');
        const hand = rect(150, 'Hand');
        Object.assign(arm, { animId: 'arm' });
        canvas.setActiveObject(hand);
        st().hangBone('arm');
        useStore.setState({ timelineOpen: true, showBones: true, isPlaying: false } as never);
        render(<RigOverlay left={10} top={20} scale={2} />);
        return { arm, hand };
    };

    it('draws a line from joint to joint; hidden with Show bones off', () => {
        setup();
        const bones = screen.getByRole('group', { name: 'Bones' });
        const line = bones.querySelector('line')!;
        // the arm's centre (50, 0) to the hand's joint (100, 0), on a page at (10, 20), 2× zoom
        expect([line.getAttribute('x1'), line.getAttribute('x2'), line.getAttribute('y1')]).toEqual(
            ['110', '210', '20'],
        );
        act(() => st().setShowBones(false));
        expect(screen.queryByRole('group', { name: 'Bones' })).toBeNull();
    });

    it("the selected bone's joint moves with the arrow keys and by dragging", () => {
        const { hand } = setup();
        const ring = screen.getByRole('button', { name: /^Joint of Hand/ });
        fireEvent.keyDown(ring, { key: 'ArrowRight' });
        expect(rigOf(hand)!.pivot).toEqual([-49, 0]);
        fireEvent.keyDown(ring, { key: 'ArrowDown', shiftKey: true });
        expect(rigOf(hand)!.pivot).toEqual([-49, 10]);

        const svg = screen.getByRole('group', { name: 'Bones' });
        svg.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
        const again = screen.getByRole('button', { name: /^Joint of Hand/ });
        fireEvent.pointerDown(again, { pointerId: 1, clientX: 0, clientY: 0 });
        // to scene (150, 0): the hand's centre
        fireEvent.pointerMove(again, { pointerId: 1, clientX: 310, clientY: 20 });
        fireEvent.pointerUp(again, { pointerId: 1 });
        expect(rigOf(hand)!.pivot).toEqual([0, 0]);
    });
});
