import { describe, expect, it } from 'vitest';
import { characterFromAnswer, describeRequest } from '../studio/describe';
import { EMOTION_IDS } from '../data/emotions';
import { BOTTOM_KINDS, HAIR_STYLES, SHOE_KINDS, TOP_KINDS } from '../schema/types';

type Props = Record<string, { enum?: string[]; properties?: Props }>;

const answer = {
    name: 'Kenji',
    gender: 'male',
    age: 45,
    build: 'heavy',
    skin: 'fair',
    eye: 'almond',
    eyeColor: '#4a2e1b',
    brow: 'thick',
    nose: 'line',
    mouth: 'neutral',
    emotion: 'angry',
    hair: { style: 'bald', color: '#141010' },
    top: { kind: 'chef-coat', color: '#ffffff' },
    bottom: { kind: 'joggers', color: '#000000' },
    shoes: { kind: 'boots', color: '#0a0a0a' },
    accessories: [{ kind: 'headband', color: '#ff0000' }],
};
const read = (patch: object = {}) =>
    characterFromAnswer(JSON.stringify({ ...answer, ...patch }), 'me');

describe('a character from a description (local AI)', () => {
    it('asks with every choice of the catalogues, within the shell limits', () => {
        const req = describeRequest('  a tall wizard ');
        const form = req.schema.properties as Props;
        expect(req.prompt).toBe('a tall wizard');
        expect(form.hair.properties!.style.enum).toEqual([...HAIR_STYLES]);
        expect(form.top.properties!.kind.enum).toEqual([...TOP_KINDS]);
        expect(form.bottom.properties!.kind.enum).toEqual([...BOTTOM_KINDS]);
        expect(form.shoes.properties!.kind.enum).toEqual([...SHOE_KINDS]);
        expect(form.emotion.enum).toEqual(EMOTION_IDS);
        // apps/desktop localAi.ts: MAX_SYSTEM 20 000, MAX_SCHEMA 50 000
        expect(req.system.length).toBeLessThan(20_000);
        expect(JSON.stringify(req.schema).length).toBeLessThan(50_000);
    });

    it('makes an editable character with the mood, the shoes and the manga look', () => {
        const c = read()!;
        expect(c).toMatchObject({ id: 'me', name: 'Kenji', source: 'custom', style: 'anime' });
        expect(c.recipeRef).toBeUndefined();
        expect(c.body).toMatchObject({ age: 45, gender: 0, bodyStyle: 'manga', fat: 0.85 });
        expect(c.emotion.id).toBe('angry');
        expect(c.emotion.intensity).toBeGreaterThan(0.5);
        expect(c.dress.top.kind).toBe('chef-coat');
        expect(c.dress.shoes.kind).toBe('boots');
        expect(c.dress.accessories.map((a) => a.kind)).toEqual(['headband']);
    });

    it('keeps the ink lines visible: pure black cloth becomes a dark grey', () => {
        const c = read()!;
        expect(c.dress.bottom.color).toBe('#1f2937');
        expect(c.dress.shoes.color).toBe('#1f2937');
        expect(c.dress.top.color).toBe('#ffffff');
    });

    it('a calm mood has no emotion strength; the frame follows the gender', () => {
        expect(read({ emotion: 'neutral' })!.emotion).toEqual({ id: 'neutral', intensity: 0 });
        expect(read({ gender: 'female' })!.body.gender).toBe(1);
        expect(read({ gender: 'androgynous' })!.body.gender).toBe(0.5);
    });

    it('never trusts the answer: unknown values fall back, what is not a form is refused', () => {
        const c = read({
            build: 'giant',
            hair: { style: 'laser', color: 'red' },
            top: null,
            shoes: 5,
            accessories: 'hat',
            age: 900,
            emotion: 'zen',
        })!;
        expect(HAIR_STYLES).toContain(c.hair.style);
        expect(TOP_KINDS).toContain(c.dress.top.kind);
        expect(c.body.age).toBeLessThanOrEqual(80);
        expect(c.emotion.id).toBe('neutral');
        expect(c.dress.accessories).toEqual([]);
        for (const bad of ['', 'Sure! Here is', '{"name":', '[]', 'null', '"text"'])
            expect(characterFromAnswer(bad, 'me')).toBeNull();
    });
});
