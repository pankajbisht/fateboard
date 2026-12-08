import type { Canvas, FabricObject, Group } from 'fabric';
import { applyClipsAt } from '@/animation/clips';
import { creationScaleOf } from '@/lib/canvas/creationScale';
import { comboStorage } from '@/lib/storage';
import type { ActingPlans, ActingStep } from '@/character/acting/sequence';
import type { Acting } from '@/character/acting/types';
import type { PoseTrack } from '@/character/rig/poseTrack';
import type { Character, CharacterCamera } from '@/character/schema/types';
import type { CameraMoveId } from '@/scene/camera/moves';
import type { ClipRecipe } from '@/scene/clips/recipe';
import type { ClipOptions } from '@/scene/combat/clip';
import type { FightCombo } from '@/scene/combat/choreo';
import type { Scene } from '@/scene/schema/types';
import type { SliceCreator } from '../types';

/**
 * Fight combos and clips (docs/COMBAT_PACK.md, Stage 4, §10). The user's own combos are kept in the project
 * database (`comboStorage`) next to the presets. A clip (a fight, actors acting, the studio's character acting) is
 * baked in a worker and drawn a frame at a time into the shared frame cache (`scene/clips`), so the page never
 * freezes; on the page it is one image the timeline steps through (`animation/clips.ts`). The clip code loads on
 * first use (the store never imports it statically). Failures are toasts and falsy results.
 */
export interface FightSlice {
    /** the user's saved combos (the presets are in `scene/combat/choreo.ts`) */
    fightCombos: FightCombo[];
    fightComboStatus: 'idle' | 'loading' | 'ready' | 'error';
    loadFightCombos: () => Promise<void>;
    /** saves a combo (a second save with the same id replaces it) */
    saveFightCombo: (combo: FightCombo) => Promise<boolean>;
    deleteFightCombo: (id: string) => Promise<boolean>;
    /** places the combo as a clip on the page, starting at the playhead, and stretches the timeline to fit */
    placeFightClip: (
        combo: string | FightCombo,
        pair?: readonly [string, string],
        extra?: Pick<ClipOptions, 'others' | 'intro' | 'camera'>,
    ) => Promise<boolean>;
    /** places two characters doing something together (a pair pose in motion, a conversation) as a clip */
    placePairClip: (
        a: string,
        b: string,
        action: string,
        seconds: number,
        camera?: CameraMoveId,
    ) => Promise<boolean>;
    /** places the chosen Scene Studio characters acting (body, eyes, mouth, hair) as a clip, like a fight clip */
    placeActingClip: (
        ids: string[],
        acting: Acting,
        plans?: ActingPlans,
        camera?: CameraMoveId,
    ) => Promise<boolean>;
    /** places the Character Studio's character acting on its own (no place around it) as a clip */
    placeCharacterClip: (acting: Acting, steps?: ActingStep[]) => Promise<boolean>;
    /** The studio character's keyed poses as a clip on the page (pro animation phase 5). */
    placeCharacterKeysClip: (track: PoseTrack) => Promise<boolean>;
    /** a clip loaded as a poster (undo, redo, page switch, reload) gets its drawings back from its recipe */
    registerFightClipEvents: (canvas: Canvas) => void;
    unregisterFightClipEvents: (canvas: Canvas) => void;
}

interface Peers {
    canvas?: Canvas | null;
    studioScene?: Scene | null;
    studioCharacter?: Character | null;
    studioCamera?: CharacterCamera;
    currentTime?: number;
    animDuration?: number;
    setAnimDuration?: (ms: number) => void;
    showToast?: (o: { message: string; tone?: string }) => void;
}

interface Mods {
    choreo: typeof import('@/scene/combat/choreo');
    recipes: typeof import('@/scene/clips/recipe');
    board: typeof import('@/scene/clips/board');
    frames: typeof import('@/scene/clips/clipFrames');
}

export const createFightSlice: SliceCreator<FightSlice> = (set, get) => {
    const peers = () => get() as Peers & FightSlice;
    let offClipEvents: (() => void) | null = null;

    /** Draws a loaded clip again, then shows the frame for the playhead. No history step: the poster is the same. */
    const revive = async (canvas: Canvas, target: FabricObject) => {
        const m = await load();
        if (!m || !(await m.board.restoreClip(target as Group, m.frames.clipFrames()))) return;
        if (!canvas.getObjects().includes(target)) return;
        applyClipsAt(canvas, peers().currentTime ?? 0);
        canvas.requestRenderAll();
    };
    const toast = (message: string) => peers().showToast?.({ message });
    let mods: Mods | null = null;

    const load = async (): Promise<Mods | null> => {
        if (mods) return mods;
        try {
            const [choreo, recipes, board, frames] = await Promise.all([
                import('@/scene/combat/choreo'),
                import('@/scene/clips/recipe'),
                import('@/scene/clips/board'),
                import('@/scene/clips/clipFrames'),
            ]);
            mods = { choreo, recipes, board, frames };
            return mods;
        } catch (err) {
            console.error('[fight] code not loaded', err);
            toast('Fight tools could not load. Check your connection and try again.');
            return null;
        }
    };

    /**
     * Puts a clip in the middle of the view at the playhead, once its first frame is drawn (the rest follow, a frame
     * per task), and makes the timeline long enough. A clip previewed in the studio is drawn already.
     */
    const putOnPage = async (m: Mods, canvas: Canvas, recipe: ClipRecipe, name: string) => {
        const start = peers().currentTime ?? 0;
        // the recipe goes with the clip: it is saved with a poster and drawn again after a load
        const group = await m.board.buildClipObject(recipe, name, start, m.frames.clipFrames());
        if (!group) return false;
        // the page was left while the first frame was drawn
        if (peers().canvas !== canvas) return true;
        const center = canvas.getVpCenter();
        group.scale(creationScaleOf(get()));
        group.set({ left: center.x, top: center.y });
        group.setCoords();
        canvas.add(group);
        canvas.setActiveObject(group);
        canvas.requestRenderAll();
        // the timeline is at least as long as the clip
        const { count, fps } = (group as Group & { fightClip: { count: number; fps: number } })
            .fightClip;
        const end = Math.ceil(start + (count / fps) * 1000);
        if ((peers().animDuration ?? 0) < end) peers().setAnimDuration?.(end);
        return true;
    };

    const setLibrary = async (raw: unknown[]) => {
        const m = await load();
        if (!m) return;
        set(
            {
                fightCombos: raw
                    .map((x) => m.choreo.parseCombo(x))
                    .filter((x): x is FightCombo => !!x),
                fightComboStatus: 'ready',
            },
            false,
            'fight/library',
        );
    };

    return {
        fightCombos: [],
        fightComboStatus: 'idle',

        loadFightCombos: async () => {
            set({ fightComboStatus: 'loading' }, false, 'fight/load');
            try {
                await setLibrary(await comboStorage.loadLibrary());
            } catch (err) {
                console.error('[fight] combos not read', err);
                set({ fightComboStatus: 'error' }, false, 'fight/loadError');
            }
        },

        saveFightCombo: async (combo) => {
            const m = await load();
            const clean = m?.choreo.parseCombo(combo);
            if (!clean) return false;
            try {
                await setLibrary(await comboStorage.upsert(clean));
                toast(`Saved the combo "${clean.name}"`);
                return true;
            } catch (err) {
                console.error('[fight] combo not saved', err);
                toast('Could not save the combo.');
                return false;
            }
        },

        deleteFightCombo: async (id) => {
            try {
                await setLibrary(await comboStorage.remove(id));
                return true;
            } catch (err) {
                console.error('[fight] combo not deleted', err);
                toast('Could not delete the combo.');
                return false;
            }
        },

        placeFightClip: async (wanted, pair, extra) => {
            const { canvas, studioScene: scene } = peers();
            if (!canvas || !scene) return false;
            const m = await load();
            if (!m) return false;
            const combo =
                typeof wanted === 'string'
                    ? (peers().fightCombos.find((c) => c.id === wanted) ??
                      m.choreo.COMBO_PRESETS.all.find((c) => c.id === wanted))
                    : wanted;
            try {
                const recipe = combo && m.recipes.comboRecipe(scene, combo, pair, extra);
                if (!combo || !recipe) {
                    toast('A fight clip needs two characters in the scene.');
                    return false;
                }
                if (!(await putOnPage(m, canvas, recipe, combo.name))) {
                    toast('This combo could not be drawn for these characters.');
                    return false;
                }
                toast(`"${combo.name}" placed on the page as a clip.`);
                return true;
            } catch (err) {
                console.error('[fight] clip not placed', err);
                toast('Could not place the fight clip on the page.');
                return false;
            }
        },

        placePairClip: async (a, b, action, seconds, camera) => {
            const { canvas, studioScene: scene } = peers();
            if (!canvas || !scene) return false;
            const m = await load();
            if (!m) return false;
            try {
                const recipe = m.recipes.pairRecipe(scene, a, b, action, seconds, camera);
                const names = [a, b].map(
                    (id) => scene.actors.find((x) => x.id === id)?.character.name,
                );
                const name = `${names.join(' and ')} together`;
                if (!(await putOnPage(m, canvas, recipe, name))) {
                    toast('These two cannot do this. Try characters of closer heights.');
                    return false;
                }
                toast(`"${name}" placed on the page as a clip.`);
                return true;
            } catch (err) {
                console.error('[fight] pair clip not placed', err);
                toast('Could not place the animation on the page.');
                return false;
            }
        },

        placeActingClip: async (ids, acting, plans, camera) => {
            const { canvas, studioScene: scene } = peers();
            if (!canvas || !scene || !ids.length) return false;
            const m = await load();
            if (!m) return false;
            try {
                const who = scene.actors.filter((a) => ids.includes(a.id));
                if (!who.length) {
                    toast('These characters are no longer in the scene.');
                    return false;
                }
                const name =
                    who.length === 1
                        ? `${who[0].character.name} acting`
                        : `${who.length} people acting`;
                const recipe = m.recipes.actingRecipe(scene, ids, acting, plans, camera);
                if (!(await putOnPage(m, canvas, recipe, name))) {
                    toast(
                        'These characters could not be animated. Check they are still in the scene.',
                    );
                    return false;
                }
                toast(`"${name}" placed on the page as a clip.`);
                return true;
            } catch (err) {
                console.error('[fight] acting clip not placed', err);
                toast('Could not place the animation on the page.');
                return false;
            }
        },

        placeCharacterClip: async (acting, steps) => {
            const { canvas, studioCharacter: character, studioCamera: camera } = peers();
            if (!canvas || !character || !camera) return false;
            const m = await load();
            if (!m) return false;
            try {
                const name = `${character.name} acting`;
                const recipe = m.recipes.characterRecipe(character, camera, acting, steps);
                if (!(await putOnPage(m, canvas, recipe, name))) {
                    toast('This character could not be animated.');
                    return false;
                }
                toast(`"${name}" placed on the page as a clip.`);
                return true;
            } catch (err) {
                console.error('[fight] character clip not placed', err);
                toast('Could not place the animation on the page.');
                return false;
            }
        },

        placeCharacterKeysClip: async (track) => {
            const { canvas, studioCharacter: character, studioCamera: camera } = peers();
            if (!canvas || !character || !camera || !track.keys.length) return false;
            const m = await load();
            if (!m) return false;
            try {
                const name = `${character.name} posed`;
                const recipe = m.recipes.keysRecipe(character, camera, track);
                if (!(await putOnPage(m, canvas, recipe, name))) {
                    toast('These poses could not be animated.');
                    return false;
                }
                toast(`"${name}" placed on the page as a clip.`);
                return true;
            } catch (err) {
                console.error('[fight] keyed pose clip not placed', err);
                toast('Could not place the animation on the page.');
                return false;
            }
        },

        registerFightClipEvents: (canvas) => {
            offClipEvents?.();
            const onAdded = (e: { target?: FabricObject }) => {
                const t = e?.target as
                    (FabricObject & { fightClip?: { recipe?: unknown } }) | undefined;
                if (!t?.fightClip?.recipe) return;
                const done = revive(canvas, t);
                // until the restore names its own, an export waits for this one (BUG-284)
                const live = t as { __clipShow?: unknown; __clipReady?: () => Promise<boolean> };
                if (!live.__clipShow) live.__clipReady ??= () => done.then(() => true);
            };
            const off = canvas.on('object:added', onAdded);
            offClipEvents = () => {
                off();
                offClipEvents = null;
            };
        },
        unregisterFightClipEvents: () => {
            offClipEvents?.();
        },
    };
};
