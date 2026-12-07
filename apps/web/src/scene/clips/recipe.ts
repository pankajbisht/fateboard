import { parsePlans, type ActingPlans, type ActingStep } from '@/character/acting/sequence';
import { parseActing, type Acting } from '@/character/acting/types';
import { parseCamera, parseCharacter } from '@/character/schema/parse';
import type { Character, CharacterCamera } from '@/character/schema/types';
import { parsePoseTrack, type PoseTrack } from '@/character/rig/poseTrack';
import type { ActingOptions } from '../acting/clip';
import { readMove, type CameraMoveId } from '../camera/moves';
import { parseCombo, type FightCombo } from '../combat/choreo';
import type { ClipOptions } from '../combat/clip';
import { parseScene } from '../schema/parse';
import type { Scene } from '../schema/types';

/**
 * What a clip on the page is baked from (docs/COMBAT_PACK.md §8 and §10): the same recipe always bakes the same
 * drawings, so only the recipe is saved and the drawings are made again after a load. Pure (no Fabric, no DOM):
 * the clip worker reads it too.
 */

/** A fight combo between two actors. No `kind`: saved this way since 2026-11-27. */
export interface FightClipRecipe {
    kind?: 'fight';
    scene: Scene;
    a: string;
    b: string;
    combo: FightCombo;
    options: ClipOptions;
}

/** One or more actors of a scene acting (2026-12-04). */
export interface ActingClipRecipe {
    kind: 'acting';
    scene: Scene;
    ids: string[];
    acting: Acting;
    options: ActingOptions;
}

/** One character acting on its own, as the studio's camera sees it, no place around it (Character mode). */
export interface CharacterClipRecipe {
    kind: 'character';
    character: Character;
    camera: CharacterCamera;
    acting: Acting;
    /** its own list of actions, one after another (missing: the one motion of `acting`) */
    steps?: ActingStep[];
}

/** One character's keyed poses (pro animation phase 5), as the studio's camera sees it. */
export interface CharacterKeysClipRecipe {
    kind: 'keys';
    character: Character;
    camera: CharacterCamera;
    track: PoseTrack;
    /** blocking preview: every key holds until the next one (the studio's preview only) */
    stepped?: boolean;
}

/** Two actors doing something together (2026-12-07): a pair pose in motion, or a conversation. */
export interface PairClipRecipe {
    kind: 'pair';
    scene: Scene;
    a: string;
    b: string;
    action: string;
    seconds: number;
    camera?: CameraMoveId;
}

export type ClipRecipe =
    | FightClipRecipe
    | ActingClipRecipe
    | PairClipRecipe
    | CharacterClipRecipe
    | CharacterKeysClipRecipe;

/** The recipe on a page clip, validated, or null. */
export function readClipRecipe(raw: unknown): ClipRecipe | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const options = r.options && typeof r.options === 'object' ? r.options : {};
    if (r.kind === 'keys') {
        const character = parseCharacter(r.character);
        const track = parsePoseTrack(r.track);
        if (!character || !track) return null;
        return {
            kind: 'keys',
            character,
            camera: parseCamera(r.camera),
            track,
            ...(r.stepped === true ? { stepped: true } : {}),
        };
    }
    if (r.kind === 'character') {
        const character = parseCharacter(r.character);
        const acting = parseActing(r.acting);
        if (!character || !acting) return null;
        const steps = parsePlans({ me: r.steps }).me;
        return {
            kind: 'character',
            character,
            camera: parseCamera(r.camera),
            acting,
            ...(steps ? { steps } : {}),
        };
    }
    const scene = parseScene(r.scene);
    if (r.kind === 'acting') {
        const acting = parseActing(r.acting);
        const ids =
            Array.isArray(r.ids) && r.ids.every((x) => typeof x === 'string') ? r.ids : null;
        if (!scene || !acting || !ids?.length) return null;
        const plans = parsePlans((options as ActingOptions).plans);
        return {
            kind: 'acting',
            scene,
            ids,
            acting,
            options: {
                ...(options as ActingOptions),
                ...(Object.keys(plans).length ? { plans } : { plans: undefined }),
            },
        };
    }
    if (r.kind === 'pair') {
        const { a, b, action, seconds } = r;
        if (!scene || typeof a !== 'string' || typeof b !== 'string') return null;
        if (typeof action !== 'string' || typeof seconds !== 'number') return null;
        const camera = readMove(r.camera);
        return { kind: 'pair', scene, a, b, action, seconds, ...(camera ? { camera } : {}) };
    }
    const combo = parseCombo(r.combo);
    if (!scene || !combo || typeof r.a !== 'string' || typeof r.b !== 'string') return null;
    return { scene, a: r.a, b: r.b, combo, options: options as ClipOptions };
}

/** The recipe as it reads back from a save, so the preview, the page clip and an undo share one key. */
function normal<T extends ClipRecipe>(r: T): T {
    return (readClipRecipe(JSON.parse(JSON.stringify(r))) ?? r) as T;
}

/** Actors of a scene acting: the Scene Studio's Animate tab previews and places this same recipe. */
export function actingRecipe(
    scene: Scene,
    ids: string[],
    acting: Acting,
    plans?: ActingPlans,
    camera?: CameraMoveId,
): ActingClipRecipe {
    const options = {
        ...(plans && Object.keys(plans).length ? { plans } : {}),
        ...(camera ? { camera } : {}),
    };
    return normal({ kind: 'acting', scene, ids: [...ids], acting, options });
}

/** The studio's character acting on its own (Character mode's Animate tab). */
export function characterRecipe(
    character: Character,
    camera: CharacterCamera,
    acting: Acting,
    steps?: ActingStep[],
): CharacterClipRecipe {
    return normal({
        kind: 'character',
        character,
        camera,
        acting,
        ...(steps?.length ? { steps } : {}),
    });
}

/** The studio character's keyed poses (Character mode's Animate tab, Keys). */
export function keysRecipe(
    character: Character,
    camera: CharacterCamera,
    track: PoseTrack,
    stepped = false,
): CharacterKeysClipRecipe {
    return normal({ kind: 'keys', character, camera, track, ...(stepped ? { stepped } : {}) });
}

/** A fight combo between two actors (the Fight tab). */
export function fightRecipe(
    scene: Scene,
    a: string,
    b: string,
    combo: FightCombo,
    options: ClipOptions,
): FightClipRecipe {
    return normal({ scene, a, b, combo, options });
}

/**
 * The clip of a combo in this scene, as previewed and placed: the two chosen fighters, else the last exchange's
 * pair, else the first two characters. Null when the scene has fewer than two.
 */
export function comboRecipe(
    scene: Scene,
    combo: FightCombo,
    pair?: readonly [string, string],
    extra: Pick<ClipOptions, 'others' | 'intro' | 'camera'> = {},
): FightClipRecipe | null {
    const has = (id: string) => scene.actors.some((x) => x.id === id);
    const last = scene.fight ? ([scene.fight.attacker, scene.fight.defender] as const) : null;
    const [a, b] = [pair, last, scene.actors.map((x) => x.id)].find(
        (p) => p && p.length > 1 && p[0] !== p[1] && has(p[0]) && has(p[1]),
    ) ?? ['', ''];
    if (!a) return null;
    const options: ClipOptions =
        combo.effects === false
            ? { intensity: 'off' }
            : {
                  intensity: scene.fight?.intensity ?? 'normal',
                  ...(scene.fight ? { effects: scene.fight.effects } : {}),
              };
    // an unset choice is dropped by `normal`
    return fightRecipe(scene, a, b, combo, { ...options, ...extra });
}

/** Two actors doing something together (the Animate tab for two). */
export function pairRecipe(
    scene: Scene,
    a: string,
    b: string,
    action: string,
    seconds: number,
    camera?: CameraMoveId,
): PairClipRecipe {
    return normal({
        kind: 'pair',
        scene,
        a,
        b,
        action,
        seconds,
        ...(camera ? { camera } : {}),
    });
}

/** JSON with the keys of every object sorted: the same recipe always reads the same. */
function stable(v: unknown): string {
    if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
    if (v && typeof v === 'object')
        return `{${Object.keys(v)
            .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
            .sort()
            .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
            .join(',')}}`;
    return JSON.stringify(v) ?? 'null';
}

/** A short stable key for a recipe (cache of drawn frames, docs/COMBAT_PACK.md §10). */
export function recipeKey(r: ClipRecipe): string {
    const text = stable(r);
    let h1 = 0x811c9dc5;
    let h2 = 5381;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193);
        h2 = (Math.imul(h2, 33) + c) | 0;
    }
    return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}${text.length.toString(36)}`;
}
