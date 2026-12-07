/**
 * The studio's Animate tab (docs/COMBAT_PACK.md §10, 2026-12-04, owner: "animation tool should be part of
 * character and scene … character animation preview should be with that"): in Character mode and Scene mode, pick
 * what the body, eyes, mouth and hair do, preview it in the stage (only when asked), then place it on the page.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- partial store state and a fake canvas */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useStore } from '@store';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { characterStorage, sceneStorage } from '@/lib/storage';
import { setClipFramesForTests } from '@/scene/clips/clipFrames';
import { createFrameCache, type Bitmap, type StartBake } from '@/scene/clips/frameCache';
import type { ClipRecipe } from '@/scene/clips/recipe';
import CharacterStudio from '../CharacterStudio';
import CharactersPanel from '../CharactersPanel';

let prev: any;
const RESET = {
    characterStudioOpen: false,
    studioCharacter: null,
    studioScene: null,
    studioMode: 'character',
    sceneSelectedActor: null,
    sceneEditingActor: null,
    scenePast: [],
    sceneFuture: [],
};
const baked: ClipRecipe[] = [];
const place = {
    acting: vi.fn(async (..._a: unknown[]) => true),
    solo: vi.fn(async (..._a: unknown[]) => true),
};

/** A frame cache with a fake worker: 4 frames, the poster at once. */
function fakeFrames() {
    const bake: StartBake = (recipe, on) => {
        baked.push(recipe);
        queueMicrotask(() => {
            on({
                type: 'meta',
                meta: { width: 100, height: 200, count: 4, fps: 12, hits: [], fullFrom: 4 },
                base: null,
                over: null,
            });
            for (let i = 0; i < 4; i++)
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
}

const tabs = (group: 'Studio tabs' | 'Scene tabs', name: string) =>
    fireEvent.click(
        within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name }),
    );
const pick = (label: string, option: string) => {
    fireEvent.click(screen.getByRole('combobox', { name: label }));
    fireEvent.click(screen.getByRole('option', { name: option }));
};

beforeEach(async () => {
    prev = useStore.getState().canvas;
    baked.length = 0;
    place.acting.mockClear();
    place.solo.mockClear();
    setClipFramesForTests(fakeFrames());
    useStore.setState({
        canvas: createFakeCanvas(),
        ...RESET,
        placeActingClip: place.acting,
        placeCharacterClip: place.solo,
    } as any);
    await characterStorage.saveDraft(undefined);
    await sceneStorage.saveDraft(undefined);
});
afterEach(() => {
    cleanup();
    setClipFramesForTests(null);
    useStore.setState({ canvas: prev, ...RESET } as any);
});

describe('Animate tab', () => {
    it('Character mode: previews in the stage only when asked, then places the character acting', async () => {
        render(<CharactersPanel />);
        fireEvent.click(screen.getByRole('button', { name: /^Meera/ }));
        await waitFor(() => expect(useStore.getState().characterStudioOpen).toBe(true));
        cleanup();
        render(<CharacterStudio />);
        tabs('Studio tabs', 'Animate');
        // no autoplay: nothing is drawn until Preview
        expect(baked).toHaveLength(0);
        expect(screen.getByRole('img', { name: /^Meera, / })).toBeTruthy();

        pick('Body', 'Wave');
        fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
        expect(screen.getByRole('img', { name: 'Meera, animation preview' })).toBeTruthy();
        expect(baked[0]).toMatchObject({ kind: 'character', acting: { posture: 'wave' } });
        // the frames come in the background; the status says so until they are all drawn
        await waitFor(() => expect(screen.getByRole('status').textContent).toBe(''));

        // a change while previewing previews the new settings
        pick('Length', '2 seconds');
        await waitFor(() => expect(baked).toHaveLength(2));
        expect(baked[1]).toMatchObject({ acting: { seconds: 2 } });

        fireEvent.click(screen.getByRole('button', { name: 'Stop preview' }));
        expect(screen.queryByRole('img', { name: 'Meera, animation preview' })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Place animation' }));
        await waitFor(() => expect(useStore.getState().characterStudioOpen).toBe(false));
        expect(place.solo).toHaveBeenCalledWith(
            expect.objectContaining({ posture: 'wave', seconds: 2 }),
            undefined,
        );
    });

    it('Scene mode: one actor or everyone; taking turns only with someone to talk to', async () => {
        render(<CharactersPanel />);
        fireEvent.click(screen.getByRole('button', { name: 'New scene' }));
        await waitFor(() => expect(useStore.getState().studioMode).toBe('scene'));
        cleanup();
        render(<CharacterStudio />);
        tabs('Scene tabs', 'Cast');
        fireEvent.click(screen.getByRole('button', { name: 'Add character' }));
        const ids = useStore.getState().studioScene!.actors.map((a) => a.id);
        expect(ids.length).toBeGreaterThan(1);

        tabs('Scene tabs', 'Animate');
        fireEvent.click(screen.getByRole('combobox', { name: 'Mouth' }));
        expect(screen.queryByRole('option', { name: 'Take turns talking' })).toBeNull();
        fireEvent.keyDown(screen.getByRole('combobox', { name: 'Mouth' }), { key: 'Escape' });

        fireEvent.click(screen.getByRole('radio', { name: 'Group' }));
        pick('Mouth', 'Take turns talking');
        fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
        expect(screen.getByRole('img', { name: 'Animation preview' })).toBeTruthy();
        expect(baked[0]).toMatchObject({ kind: 'acting', ids });

        fireEvent.click(screen.getByRole('button', { name: 'Place animation' }));
        await waitFor(() => expect(place.acting).toHaveBeenCalled());
        expect(place.acting.mock.calls[0][0]).toEqual(ids);
        expect(place.acting.mock.calls[0][1]).toMatchObject({ mouth: 'turns' });
    });

    it('body motions are grouped; walking can cross the scene or stay on the spot; a motion sets its mouth', async () => {
        render(<CharactersPanel />);
        fireEvent.click(screen.getByRole('button', { name: 'New scene' }));
        await waitFor(() => expect(useStore.getState().studioMode).toBe('scene'));
        cleanup();
        render(<CharacterStudio />);
        tabs('Scene tabs', 'Cast');
        fireEvent.click(screen.getByRole('button', { name: 'Add character' }));
        tabs('Scene tabs', 'Animate');

        // moving, talking, gestures, feelings and fighting are all in the one list
        fireEvent.click(screen.getByRole('combobox', { name: 'Body' }));
        for (const name of [
            'Walk',
            'Run',
            'Jump',
            'Talk with hands',
            'Clap',
            'Punches (shadow boxing)',
        ])
            expect(screen.getByRole('option', { name })).toBeTruthy();
        fireEvent.keyDown(screen.getByRole('combobox', { name: 'Body' }), { key: 'Escape' });
        expect(screen.queryByRole('switch', { name: /Move across the scene/ })).toBeNull();

        pick('Body', 'Laugh (shoulders shake)');
        expect(screen.getByRole('combobox', { name: 'Mouth' }).textContent).toContain('Laugh');

        pick('Body', 'Walk');
        const across = screen.getByRole('switch', { name: /Move across the scene/ });
        expect(across.getAttribute('aria-checked')).toBe('true');
        fireEvent.click(across);
        fireEvent.click(screen.getByRole('button', { name: 'Place animation' }));
        await waitFor(() => expect(place.acting).toHaveBeenCalled());
        expect(place.acting.mock.calls[0][1]).toMatchObject({ posture: 'walk', across: false });
    });
});
