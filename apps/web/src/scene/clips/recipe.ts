import { parseActing, type Acting } from '@/character/acting/types';
import { parseCamera, parseCharacter } from '@/character/schema/parse';
import type { Character, CharacterCamera } from '@/character/schema/types';
import type { ActingOptions } from '../acting/clip';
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
}

export type ClipRecipe = FightClipRecipe | ActingClipRecipe | CharacterClipRecipe;

/** The recipe on a page clip, validated, or null. */
export function readClipRecipe(raw: unknown): ClipRecipe | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const options = r.options && typeof r.options === 'object' ? r.options : {};
    if (r.kind === 'character') {
        const character = parseCharacter(r.character);
        const acting = parseActing(r.acting);
        if (!character || !acting) return null;
        return { kind: 'character', character, camera: parseCamera(r.camera), acting };
    }
    const scene = parseScene(r.scene);
    if (r.kind === 'acting') {
        const acting = parseActing(r.acting);
        const ids =
            Array.isArray(r.ids) && r.ids.every((x) => typeof x === 'string') ? r.ids : null;
        if (!scene || !acting || !ids?.length) return null;
        return { kind: 'acting', scene, ids, acting, options: options as ActingOptions };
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
export function actingRecipe(scene: Scene, ids: string[], acting: Acting): ActingClipRecipe {
    return normal({ kind: 'acting', scene, ids: [...ids], acting, options: {} });
}

/** The studio's character acting on its own (Character mode's Animate tab). */
export function characterRecipe(
    character: Character,
    camera: CharacterCamera,
    acting: Acting,
): CharacterClipRecipe {
    return normal({ kind: 'character', character, camera, acting });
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
