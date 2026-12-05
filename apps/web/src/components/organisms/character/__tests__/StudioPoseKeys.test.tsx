/**
 * Character Studio skeleton keys (pro animation phase 5, docs/CHARACTER_STUDIO.md "Pose keys"): the Poses tab turns
 * joints, pins hands and feet and shows drag handles on the figure; the Animate tab's Pose keys keys poses on a
 * strip, adds breakdowns, previews smooth or stepped, and places the clip.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- partial store state and a fake canvas */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useStore } from '@store';
import { EMPTY_POSE_TRACK } from '@/character/rig/poseTrack';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { characterStorage } from '@/lib/storage';
import { setClipFramesForTests } from '@/scene/clips/clipFrames';
import { createFrameCache, type Bitmap, type StartBake } from '@/scene/clips/frameCache';
import type { ClipRecipe } from '@/scene/clips/recipe';
import CharacterStudio from '../CharacterStudio';
import CharactersPanel from '../CharactersPanel';

let prev: any;
const RESET = {
    characterStudioOpen: false,
    studioCharacter: null,
    studioMode: 'character',
    poseTrack: EMPTY_POSE_TRACK,
    poseKeyTime: 0,
    studioPins: {},
    studioPoseJoint: 'upperArmL',
};
const baked: ClipRecipe[] = [];
const placeKeys = vi.fn(async (..._a: unknown[]) => true);

/** A frame cache with a fake worker: 2 frames at once. */
const fakeFrames = () => {
    const bake: StartBake = (recipe, on) => {
        baked.push(recipe);
        queueMicrotask(() => {
            on({
                type: 'meta',
                meta: { width: 100, height: 200, count: 2, fps: 12, hits: [], fullFrom: 2 },
                base: null,
                over: null,
            });
            for (let i = 0; i < 2; i++)
                on({ type: 'frame', i, svg: `f${i}`, box: [0, 0, 100, 200] });
            on({ type: 'done' });
        });
        return { cancel() {} };
    };
    return createFrameCache({
        bake,
        raster: async (_s, w, h) => ({ width: w, height: h }) as Bitmap,
        budget: 2 ** 26,
        maxScale: 1,
        yieldToMain: async () => {},
    });
};
const tab = (name: string) =>
    fireEvent.click(
        within(screen.getByRole('radiogroup', { name: 'Studio tabs' })).getByRole('radio', {
            name,
        }),
    );
const pick = (label: string, option: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: label }));
    fireEvent.click(screen.getByRole('option', { name: option }));
};
const slide = (name: string, value: number) =>
    fireEvent.change(screen.getByRole('slider', { name }), { target: { value: String(value) } });
const pose = () => useStore.getState().studioCharacter!.rig.pose;

async function openStudio() {
    render(<CharactersPanel />);
    fireEvent.click(screen.getByRole('button', { name: /^Meera/ }));
    await waitFor(() => expect(useStore.getState().characterStudioOpen).toBe(true));
    cleanup();
    render(<CharacterStudio />);
}

beforeEach(async () => {
    prev = useStore.getState().canvas;
    baked.length = 0;
    placeKeys.mockClear();
    setClipFramesForTests(fakeFrames());
    useStore.setState({
        canvas: createFakeCanvas(),
        ...RESET,
        placeCharacterKeysClip: placeKeys,
    } as any);
    await characterStorage.saveDraft(undefined);
});
afterEach(() => {
    cleanup();
    setClipFramesForTests(null);
    useStore.setState({ canvas: prev, ...RESET } as any);
});

describe('Poses tab: joints, pins and handles', () => {
    it('turns the chosen joint, pins a hand, and moves a foot with its handle', async () => {
        await openStudio();
        // the handles show only while posing
        expect(screen.queryByRole('group', { name: 'Hand and foot handles' })).toBeNull();
        tab('Poses');
        expect(screen.getByRole('group', { name: 'Hand and foot handles' })).toBeTruthy();

        pick('Joint', 'Left knee');
        slide('Bend', 45);
        expect(pose().joints.lowerLegL?.x).toBe(45);
        expect(screen.getByRole('img', { name: /^Meera, custom pose/ })).toBeTruthy();

        const pin = screen.getByRole('button', { name: 'Pin left hand' });
        fireEvent.click(pin);
        expect(pin.getAttribute('aria-pressed')).toBe('true');
        expect(useStore.getState().studioPins.handL).toHaveLength(3);

        const before = pose().joints.upperLegR;
        fireEvent.keyDown(screen.getByRole('button', { name: /^Move the right foot/ }), {
            key: 'ArrowUp',
            shiftKey: true,
        });
        expect(pose().joints.upperLegR).not.toEqual(before);
        // the character now stands on the other foot
        expect(pose().ground).toBe('left');
    }, 15_000); // ~1.5 s alone; the 5 s default timed out on a loaded CI shard (CI, 2026-12-05)
});

describe('Animate tab: pose keys', () => {
    it('keys poses on the strip, adds a breakdown, previews smooth and stepped, then places the clip', async () => {
        await openStudio();
        tab('Animate');
        fireEvent.click(
            within(screen.getByRole('radiogroup', { name: 'How it moves' })).getByRole('radio', {
                name: 'Pose keys',
            }),
        );
        const placeBtn = () => screen.getByRole('button', { name: 'Place animation' });
        expect(placeBtn().hasAttribute('disabled')).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Key pose' }));
        expect(screen.getByRole('button', { name: 'Key pose at 0 s' })).toBeTruthy();
        // keying again at the same time replaces the key
        expect(screen.getByRole('button', { name: 'Key again' })).toBeTruthy();

        slide('Time', 2);
        useStore.getState().turnStudioJoint('upperArmL', { x: -100, y: 0, z: 20 });
        fireEvent.click(screen.getByRole('button', { name: 'Key pose' }));
        slide('Time', 1);
        slide('Breakdown', 25);
        fireEvent.click(screen.getByRole('button', { name: 'Add breakdown' }));
        const strip = within(screen.getByRole('group', { name: 'Keys' }));
        expect(strip.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
            'Key pose at 0 s',
            'Breakdown at 1 s',
            'Key pose at 2 s',
        ]);
        // the selected key's easing
        pick('Move to the next key', 'Hold until the next key');
        expect(useStore.getState().poseTrack.keys[1].easing).toBe('hold');

        fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
        expect(baked[0]).toMatchObject({ kind: 'keys' });
        expect(baked[0]).not.toHaveProperty('stepped');
        fireEvent.click(screen.getByRole('switch', { name: /Stepped preview/ }));
        await waitFor(() => expect(baked.at(-1)).toMatchObject({ kind: 'keys', stepped: true }));

        // clicking a key shows its pose
        fireEvent.click(strip.getByRole('button', { name: 'Key pose at 0 s' }));
        expect(useStore.getState().poseKeyTime).toBe(0);

        fireEvent.click(placeBtn());
        await waitFor(() => expect(useStore.getState().characterStudioOpen).toBe(false));
        expect(placeKeys).toHaveBeenCalledWith(
            expect.objectContaining({ seconds: 3, keys: expect.any(Array) }),
        );
        expect((placeKeys.mock.calls[0][0] as any).keys).toHaveLength(3);
    });
});
