import { describe, expect, it } from 'vitest';
import { followStyle, parseSharedStyles, restyleJson, type SharedStyle } from '../sharedStyles';

const color = (value: string): SharedStyle => ({ id: 'c', name: 'Brand', kind: 'color', value });
const heading = (fontSize: number): SharedStyle => ({
    id: 't',
    name: 'Heading',
    kind: 'text',
    value: { fontFamily: 'Inter', fontSize },
});

describe('shared styles', () => {
    it('only objects that use the style and still look like it follow', () => {
        const [before, next] = [color('#ff0000'), color('#00ff00')];
        const use = { fill: 'c' };
        expect(followStyle({ fill: '#FF0000' }, use, before, next)).toEqual({ fill: '#00ff00' });
        expect(followStyle({ fill: '#123456' }, use, before, next)).toBeNull(); // recoloured by hand
        expect(followStyle({ fill: '#ff0000' }, undefined, before, next)).toBeNull();
        expect(followStyle({ stroke: '#ff0000' }, { stroke: 'c' }, before, next)).toEqual({
            stroke: '#00ff00',
        });
    });

    it('a text keeps what was changed by hand and follows in the rest', () => {
        const text = { fontFamily: 'Lora', fontSize: 20 };
        expect(followStyle(text, { text: 't' }, heading(20), heading(32))).toEqual({
            fontSize: 32,
        });
    });

    it('restyles a saved page in any depth, and returns the same JSON when nothing uses it', () => {
        const plain = { objects: [{ fill: '#ff0000' }] };
        expect(restyleJson(plain, color('#ff0000'), color('#00ff00'))).toBe(plain);
        const page = {
            objects: [{ objects: [{ fill: '#ff0000', styleLinks: { fill: 'c' } }] }, plain],
        };
        const out = restyleJson(page, color('#ff0000'), color('#00ff00'));
        expect(out.objects[0]).toMatchObject({ objects: [{ fill: '#00ff00' }] });
        expect(out.objects[1]).toBe(plain);
        expect(page.objects[0]).toMatchObject({ objects: [{ fill: '#ff0000' }] }); // not changed in place
    });

    it('reads a damaged file without failing', () => {
        expect(parseSharedStyles('x')).toEqual([]);
        expect(
            parseSharedStyles([
                null,
                { id: 'a' },
                color('#fff'),
                { ...heading(1), value: { fontSize: {}, lineHeight: 2 } },
            ]),
        ).toEqual([color('#fff'), { ...heading(1), value: { lineHeight: 2 } }]);
    });
});
