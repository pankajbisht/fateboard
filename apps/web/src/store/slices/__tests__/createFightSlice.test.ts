// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { RECIPES, fromRecipe } from '@/character/data/recipes';
import type { Acting } from '@/character/acting/types';
import { DEFAULT_CAMERA } from '@/character/schema/parse';
import { newScene } from '@/scene/schema/parse';
import { createHarness } from '@/test/sliceHarness';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { createFightSlice, type FightSlice } from '../createFightSlice';

const { saved, restore, build, group, frames } = vi.hoisted(() => {
    const group = {
        scale: () => {},
        set: () => {},
        setCoords: () => {},
        fightClip: { count: 24, fps: 12 },
    };
    return {
        saved: [] as unknown[],
        restore: vi.fn(async (..._a: unknown[]) => true),
        // drawing needs a DOM and a worker (covered in scene/__tests__/clipBoard.test.ts); here only the call
        build: vi.fn(async (..._a: unknown[]) => group as unknown),
        group,
        frames: { the: 'frame cache' },
    };
});
vi.mock('@/scene/clips/board', async (real) => ({
    ...(await real<typeof import('@/scene/clips/board')>()),
    restoreClip: restore,
    buildClipObject: build,
}));
vi.mock('@/scene/clips/clipFrames', () => ({ clipFrames: () => frames }));
vi.mock('@/lib/storage', () => ({
    comboStorage: {
        loadLibrary: async () => [...saved],
        upsert: async (item: { id: string }) => {
            const i = saved.findIndex((x) => (x as { id: string }).id === item.id);
            if (i >= 0) saved[i] = item;
            else saved.push(item);
            return [...saved];
        },
        remove: async (id: string) => {
            const i = saved.findIndex((x) => (x as { id: string }).id === id);
            if (i >= 0) saved.splice(i, 1);
            return [...saved];
        },
    },
}));

const make = (extra: Record<string, unknown> = {}) =>
    createHarness<FightSlice & Record<string, unknown>>([createFightSlice as never], {
        canvas: null,
        showToast: vi.fn(),
        ...extra,
    });

const combo = {
    id: 'my-combo',
    name: 'Jab, cross',
    tags: [],
    stanceA: 'orthodox' as const,
    stanceB: 'orthodox' as const,
    steps: [
        { by: 'a' as const, exchange: 'jab-slip' },
        { by: 'a' as const, exchange: 'cross-hit' },
    ],
};

describe('fight slice (docs/COMBAT_PACK.md)', () => {
    it('starts with no saved combos', () => {
        expect(make().get().fightCombos).toEqual([]);
        expect(make().get().fightComboStatus).toBe('idle');
    });

    it('saves, lists, loads and deletes a combo', async () => {
        const h = make();
        expect(await h.get().saveFightCombo(combo)).toBe(true);
        expect(h.get().fightCombos.map((c) => c.id)).toEqual(['my-combo']);
        const fresh = make();
        await fresh.get().loadFightCombos();
        expect(fresh.get().fightComboStatus).toBe('ready');
        expect(fresh.get().fightCombos[0].steps).toHaveLength(2);
        expect(await fresh.get().deleteFightCombo('my-combo')).toBe(true);
        expect(fresh.get().fightCombos).toEqual([]);
    });

    it('refuses a combo with no known exchange', async () => {
        const h = make();
        expect(
            await h.get().saveFightCombo({ ...combo, steps: [{ by: 'a', exchange: 'nope' }] }),
        ).toBe(false);
    });

    it('does nothing without a canvas or a scene', async () => {
        expect(await make().get().placeFightClip('sparring')).toBe(false);
    });

    // 2026-11-27: clips are saved as a poster + recipe; a loaded one (undo, page switch, reload) is drawn again
    it('draws a loaded clip again and shows the frame for the playhead', async () => {
        const canvas = createFakeCanvas();
        const render = vi.spyOn(canvas, 'requestRenderAll');
        const h = make({ canvas, currentTime: 0 });
        h.get().registerFightClipEvents(canvas as never);
        const poster = { fightClip: { recipe: {}, first: 0, count: 2, start: 0, fps: 24 } };
        canvas.add(poster as never);
        canvas.add({ id: 'plain' } as never);
        await vi.waitFor(() => expect(render).toHaveBeenCalled());
        expect(restore).toHaveBeenCalledTimes(1);
        expect(restore.mock.calls[0]).toEqual([poster, frames]);

        h.get().unregisterFightClipEvents(canvas as never);
        canvas.add({ ...poster } as never);
        await new Promise((r) => setTimeout(r, 0));
        expect(restore).toHaveBeenCalledTimes(1);
    });

    it('an export started right after loading can wait for the clip (BUG-284)', async () => {
        const canvas = createFakeCanvas();
        const h = make({ canvas, currentTime: 0 });
        h.get().registerFightClipEvents(canvas as never);
        const poster: { fightClip: object; __clipReady?: () => Promise<boolean> } = {
            fightClip: { recipe: {} },
        };
        restore.mockClear();
        canvas.add(poster as never);
        expect(poster.__clipReady).toBeTypeOf('function');
        await poster.__clipReady!();
        expect(restore).toHaveBeenCalledTimes(1);
    });
});

// 2026-12-04 (owner): animation for one character too, and for two or more (docs/COMBAT_PACK.md "Acting clips")
describe('acting clips', () => {
    const acting: Acting = {
        posture: 'wave',
        eyes: 'blink',
        mouth: 'talk',
        hair: 'still',
        seconds: 2,
    };
    const scene = () => ({
        ...newScene(),
        actors: [
            {
                id: 'a',
                character: fromRecipe(RECIPES[4], 'a'),
                x: 0,
                z: 0,
                facing: 0,
                lookAt: null,
            },
        ],
    });

    it('does nothing without a canvas, a scene or anyone chosen', async () => {
        expect(await make().get().placeActingClip(['a'], acting)).toBe(false);
        const canvas = createFakeCanvas();
        expect(await make({ canvas }).get().placeActingClip(['a'], acting)).toBe(false);
        expect(await make({ canvas, studioScene: scene() }).get().placeActingClip([], acting)).toBe(
            false,
        );
    });

    it('places one character acting as a clip at the playhead and stretches the timeline', async () => {
        build.mockClear();
        const canvas = createFakeCanvas();
        const setAnimDuration = vi.fn();
        const h = make({
            canvas,
            studioScene: scene(),
            currentTime: 500,
            animDuration: 1000,
            setAnimDuration,
        });
        expect(await h.get().placeActingClip(['a'], acting)).toBe(true);
        expect(build).toHaveBeenCalledTimes(1);
        const [recipe, , start, cache] = build.mock.calls[0];
        expect(recipe).toMatchObject({ kind: 'acting', ids: ['a'], acting });
        expect(start).toBe(500);
        // the studio preview's cache: a clip previewed first costs nothing to place
        expect(cache).toBe(frames);
        expect(canvas.getObjects()).toContain(group);
        // 24 drawings at 12 a second, from 500 ms
        expect(setAnimDuration).toHaveBeenCalledWith(2500);
    });

    it('refuses characters who are not in the scene, and a clip that cannot be drawn', async () => {
        const showToast = vi.fn();
        const h = make({ canvas: createFakeCanvas(), studioScene: scene(), showToast });
        expect(await h.get().placeActingClip(['nobody'], acting)).toBe(false);
        expect(showToast).toHaveBeenCalled();
        build.mockResolvedValueOnce(null);
        expect(await h.get().placeActingClip(['a'], acting)).toBe(false);
        expect(showToast).toHaveBeenCalledTimes(2);
    });

    it("places the Character Studio's character on its own", async () => {
        build.mockClear();
        const canvas = createFakeCanvas();
        const character = fromRecipe(RECIPES[4], 'solo');
        expect(await make({ canvas }).get().placeCharacterClip(acting)).toBe(false);
        const h = make({ canvas, studioCharacter: character, studioCamera: DEFAULT_CAMERA });
        expect(await h.get().placeCharacterClip(acting)).toBe(true);
        expect(build.mock.calls[0][0]).toMatchObject({ kind: 'character', acting });
        expect(build.mock.calls[0][1]).toBe(`${character.name} acting`);
        expect(canvas.getObjects()).toContain(group);
    });

    it("places the studio character's keyed poses (pro animation phase 5)", async () => {
        build.mockClear();
        const canvas = createFakeCanvas();
        const character = fromRecipe(RECIPES[4], 'solo');
        const h = make({ canvas, studioCharacter: character, studioCamera: DEFAULT_CAMERA });
        const track = {
            seconds: 2,
            keys: [
                {
                    id: 'k',
                    t: 0,
                    pose: character.rig.pose,
                    kind: 'key' as const,
                    easing: 'auto' as const,
                },
            ],
        };
        expect(await h.get().placeCharacterKeysClip({ seconds: 2, keys: [] })).toBe(false);
        expect(await h.get().placeCharacterKeysClip(track)).toBe(true);
        expect(build.mock.calls[0][0]).toMatchObject({ kind: 'keys', track: { seconds: 2 } });
        expect(build.mock.calls[0][1]).toBe(`${character.name} posed`);
        expect(canvas.getObjects()).toContain(group);
    });
});
