// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { tooLargeMessage } from '../sizeLimit';

const MB = 1024 * 1024;
const file = (name: string, size: number) => ({ name, size }) as File;

describe('opened file size limits (BUG-161)', () => {
    it.each([
        ['a.png', 100],
        ['a.svg', 20],
        ['a.pdf', 200],
        ['a.psd', 500],
    ])('%s opens at %i MB and is refused above it', (name, limit) => {
        const type = name.endsWith('png') ? 'image' : (name.split('.')[1] as 'svg' | 'pdf' | 'psd');
        expect(tooLargeMessage(file(name, limit * MB), type)).toBeNull();
        expect(tooLargeMessage(file(name, limit * MB + 1), type)).toContain(`${limit} MB`);
    });

    it('never refuses a saved project', () => {
        expect(tooLargeMessage(file('a.fateboard', 4000 * MB), 'fabric-json')).toBeNull();
    });
});
