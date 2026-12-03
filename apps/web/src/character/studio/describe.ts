import { EMOTION_IDS } from '../data/emotions';
import { BUILDS, SKIN_TONES, fromRecipe, type CharacterRecipe } from '../data/recipes';
import { ACCESSORY_KINDS } from '../schema/garmentKinds';
import { parseCharacter } from '../schema/parse';
import {
    BOTTOM_KINDS,
    BROW_STYLES,
    EYE_STYLES,
    HAIR_STYLES,
    MOUTH_STYLES,
    NOSE_STYLES,
    SHOE_KINDS,
    TOP_KINDS,
    type Character,
} from '../schema/types';

/**
 * "Describe your character" (local AI, 2026-12-03): the model does not draw. It fills in this form, whose choices
 * are the studio's own catalogues, and the answer becomes a normal, editable character. Pure: the platform port
 * asks the model. The shell refuses a system text over 20 000 and a schema over 50 000 letters.
 */
export const MAX_DESCRIPTION = 1000;

const GENDERS: Record<string, number> = { male: 0, female: 1, androgynous: 0.5 };
const MOOD_STRENGTH = 0.8;
/** Pure black cloth hides the ink lines: the catalogue's dark grey instead. */
const SOFT_BLACK = '#1f2937';

const choice = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const color = { type: 'string', pattern: '^#[0-9a-f]{6}$' };
const form = (properties: Record<string, unknown>) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
});
const item = (kinds: readonly string[]) => form({ kind: choice(kinds), color });

const SCHEMA = form({
    name: { type: 'string' },
    gender: choice(Object.keys(GENDERS)),
    age: { type: 'integer' },
    build: choice(Object.keys(BUILDS)),
    skin: choice(SKIN_TONES.map((t) => t.id)),
    eye: choice(EYE_STYLES),
    eyeColor: color,
    brow: choice(BROW_STYLES),
    nose: choice(NOSE_STYLES),
    mouth: choice(MOUTH_STYLES),
    emotion: choice(EMOTION_IDS),
    hair: form({ style: choice(HAIR_STYLES), color }),
    top: item(TOP_KINDS),
    bottom: item(BOTTOM_KINDS),
    shoes: item(SHOE_KINDS),
    accessories: { type: 'array', maxItems: 4, items: item(ACCESSORY_KINDS) },
});

const SYSTEM = `You design manga characters by filling in a JSON form.
Follow every detail of the description. Choose the closest value of each list. Colours are lowercase hex.
The mood goes in "emotion" and decides the face: grumpy, strict or rude = angry; cocky, arrogant, sly, rival or villain = smug; shy = embarrassed; brave or serious = determined; cheerful = happy; calm or not mentioned = neutral.
Tough, cocky, angry or cool people have "sharp" eyes and "angry" or "thick" brows; "sparkle" eyes are only for cute, innocent people. Use a "neutral" or "small" mouth unless a smile is asked for.
Only add accessories the description mentions; else leave the list empty. Give a fitting short name.
The form:
${JSON.stringify(SCHEMA)}`;

export const describeRequest = (text: string) => ({
    system: SYSTEM,
    prompt: text.trim(),
    schema: SCHEMA as Record<string, unknown>,
});

type Raw = Record<string, unknown>;
const isForm = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);

const inkable = (garment: unknown) => {
    if (!isForm(garment) || typeof garment.color !== 'string') return garment;
    const dark = /^#([01][0-9a-f]){3}$/i.test(garment.color);
    return dark ? { ...garment, color: SOFT_BLACK } : garment;
};

/** The filled-in form as a character; null when it is not one. Every value is checked again by `parseCharacter`. */
export function characterFromAnswer(json: string, id: string): Character | null {
    let o: unknown;
    try {
        o = JSON.parse(json);
    } catch {
        return null;
    }
    if (!isForm(o)) return null;
    const base = fromRecipe(
        { ...o, gender: GENDERS[String(o.gender)] ?? 0.5 } as unknown as CharacterRecipe,
        id,
    );
    const mood = (EMOTION_IDS as readonly unknown[]).includes(o.emotion) ? o.emotion : 'neutral';
    return parseCharacter({
        ...base,
        source: 'custom',
        recipeRef: undefined,
        dress: {
            top: inkable(o.top),
            bottom: inkable(o.bottom),
            shoes: inkable(o.shoes),
            accessories: o.accessories,
        },
        emotion: { id: mood, intensity: mood === 'neutral' ? 0 : MOOD_STRENGTH },
    });
}
