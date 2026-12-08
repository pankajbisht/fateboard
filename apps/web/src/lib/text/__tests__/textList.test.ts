// @vitest-environment node
/** Lists in plain text: markers, numbering, levels and the keys. */
import { describe, expect, it } from 'vitest';
import { applyChange, indentList, listKey, listKindAt, toggleCheck, toggleList } from '../textList';

const key = (k: string, o: object = {}) =>
    ({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...o }) as never;
/** Press a key with the caret (or selection) marked by `|`. */
const press = (marked: string, k: string, o: object = {}) => {
    const start = marked.indexOf('|');
    const end = marked.lastIndexOf('|');
    const text = marked.replaceAll('|', '');
    const change = listKey(key(k, o), text, start, end > start ? end - 1 : start);
    if (!change) return null;
    const next = applyChange(text, change);
    return change.caret === undefined
        ? next
        : `${next.slice(0, change.caret)}|${next.slice(change.caret)}`;
};

describe('toggleList', () => {
    it('makes a list, switches its kind and takes it off again; blank lines stay blank', () => {
        const bullets = applyChange('a\n\nb', toggleList('a\n\nb', 'bullet'));
        expect(bullets).toBe('• a\n\n• b');
        expect(listKindAt(bullets)).toBe('bullet');
        expect(applyChange(bullets, toggleList(bullets, 'check'))).toBe('☐ a\n\n☐ b');
        expect(applyChange(bullets, toggleList(bullets, 'bullet'))).toBe('a\n\nb');
    });

    it('numbers count up, only on the chosen lines', () => {
        expect(applyChange('a\nb\nc', toggleList('a\nb\nc', 'number'))).toBe('1. a\n2. b\n3. c');
        expect(applyChange('a\nb\nc', toggleList('a\nb\nc', 'number', 2, 5))).toBe('a\n1. b\n2. c');
        expect(applyChange('', toggleList('', 'bullet'))).toBe('• ');
    });

    it('a sentence that starts with a year is not a list', () => {
        expect(listKindAt('2024. A year')).toBeNull();
    });
});

describe('keys', () => {
    it('Enter continues the list and renumbers what follows', () => {
        expect(press('• a|', 'Enter')).toBe('• a\n• |');
        expect(press('1. a|\n2. b', 'Enter')).toBe('1. a\n2. |\n3. b');
        expect(press('☑ a|b', 'Enter')).toBe('☑ a\n☐ |b');
    });

    it('Enter on an empty item goes one level out, then ends the list', () => {
        expect(press('• a\n    ◦ |', 'Enter')).toBe('• a\n• |');
        expect(press('• a\n• |', 'Enter')).toBe('• a\n|');
    });

    it('Tab and Shift + Tab change the level; numbers restart inside and go on outside', () => {
        expect(press('1. a\n2. b|\n3. c', 'Tab')).toBe('1. a\n    1. b\n2. c');
        expect(press('1. a\n    1. b|\n2. c', 'Tab', { shiftKey: true })).toBe('1. a\n2. b\n3. c');
        expect(press('☐ a\n☑ b|', 'Tab')).toBe('☐ a\n    ☑ b');
        expect(indentList('• a', 0, 0, -1)).toBeNull();
    });

    it('Space after -, * or [] starts a list', () => {
        expect(press('-|', ' ')).toBe('• |');
        expect(press('x\n[]|', ' ')).toBe('x\n☐ |');
        expect(press('a -|', ' ')).toBeNull();
    });

    it('leaves other keys, plain lines, shortcuts and IME typing alone', () => {
        expect(press('a|', 'Enter')).toBeNull();
        expect(press('a|', 'Tab')).toBeNull();
        expect(press('• a|', 'b')).toBeNull();
        expect(press('• a|', 'Enter', { metaKey: true })).toBeNull();
        expect(press('• a|', 'Enter', { isComposing: true })).toBeNull();
    });
});

it('a checklist box ticks; the same sign inside a sentence does not', () => {
    expect(applyChange('☐ a', toggleCheck('☐ a', 0)!)).toBe('☑ a');
    expect(applyChange('☑ a', toggleCheck('☑ a', 0)!)).toBe('☐ a');
    expect(toggleCheck('see ☐ a', 4)).toBeNull();
    expect(toggleCheck('☐ a ☐', 4)).toBeNull();
});

describe('ticks come from the marker (BUG-293)', () => {
    it('indenting an unticked item that mentions the tick leaves it unticked', () => {
        const text = '☐ press ☑ to finish';
        expect(applyChange(text, indentList(text, 0, 0, 1)!)).toBe('    ☐ press ☑ to finish');
    });
    it('turning a mixed selection into a checklist keeps ticked items ticked', () => {
        const text = '☑ done\nplain';
        expect(applyChange(text, toggleList(text, 'check'))).toBe('☑ done\n☐ plain');
    });
});
