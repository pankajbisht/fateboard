import { Group, Rect, Textbox } from 'fabric';
import { describe, expect, it } from 'vitest';
import { countInJson, findMatches, replaceEdits } from '../findText';
import { allTexts } from '@/lib/canvas/pageTexts';
import { applyChange } from '../textList';

describe('find and replace', () => {
    it('finds without case by default, never overlapping; whole words on request', () => {
        expect(findMatches('Cat concat CAT', 'cat')).toEqual([0, 7, 11]);
        expect(findMatches('Cat concat CAT', 'cat', { matchCase: true })).toEqual([7]);
        expect(findMatches('Cat concat CAT', 'cat', { wholeWord: true })).toEqual([0, 11]);
        expect(findMatches('aaaa', 'aa')).toEqual([0, 2]);
        expect(findMatches('naïve née', 'né', { wholeWord: true })).toEqual([]);
        expect(findMatches('abc', '')).toEqual([]);
    });

    it('a letter whose lower case is longer does not shift the matches after it', () => {
        expect(findMatches('İ cat', 'cat')).toEqual([2]);
    });

    it('replaces every match, also with a longer or an empty text', () => {
        const replace = (text: string, q: string, by: string) =>
            applyChange(text, replaceEdits(findMatches(text, q), q, by));
        expect(replace('a-b-c', '-', ' and ')).toBe('a and b and c');
        expect(replace('a-b-c', '-', '')).toBe('abc');
    });

    it('counts in the JSON of other pages, groups included', () => {
        const json = { objects: [{ text: 'Fate' }, { objects: [{ text: 'fate fate' }] }, {}] };
        expect(countInJson(json, 'fate', {})).toBe(3);
        expect(countInJson(null, 'fate', {})).toBe(0);
    });

    it('looks at texts in groups and in text shapes, with the object that sits on the page', () => {
        const [plain, inner, label] = [new Textbox('a'), new Textbox('b'), new Textbox('c')];
        const shape = Object.assign(new Group([new Rect(), label]), {
            isTextShape: true,
            __text: label,
        });
        const group = new Group([inner, shape]);
        const found = allTexts([plain, group, new Rect()]);
        expect(found.map((t) => t.text.text)).toEqual(['a', 'b', 'c']);
        expect(found[2]).toMatchObject({ shape, top: group });
    });
});
