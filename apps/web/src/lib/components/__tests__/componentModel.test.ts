// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
    countInstances,
    definitionOf,
    mapInstances,
    mergeInstance,
    parseComponents,
    plainInstance,
    tagParts,
    type Json,
} from '../componentModel';

const part = (componentPart: string, more: Json = {}): Json => ({
    type: 'Rect',
    componentPart,
    left: 0,
    fill: '#fff',
    ...more,
});
const button = (parts: Json[], more: Json = {}): Json => ({
    type: 'Group',
    left: 0,
    top: 0,
    opacity: 1,
    scaleX: 1,
    objects: parts,
    ...more,
});
const parts = (o: Json) => o.objects as Json[];

describe('mergeInstance', () => {
    const before = button([part('box'), part('label', { type: 'IText', text: 'Button' })]);
    const mine = button([part('box'), part('label', { type: 'IText', text: 'Buy', left: 7 })], {
        left: 300,
        top: 40,
        angle: 10,
        id: 'copy-1',
        componentId: 'c',
    });

    it('takes the new look, keeps what the copy changed, and where it is', () => {
        const next = button([
            part('box', { fill: '#f00', left: 5 }),
            part('label', { type: 'IText', text: 'Button', left: 9, fontSize: 30 }),
        ]);
        const out = mergeInstance(before, next, mine);
        expect(out).toMatchObject({
            left: 300,
            top: 40,
            angle: 10,
            id: 'copy-1',
            componentId: 'c',
        });
        expect(parts(out)[0]).toMatchObject({ fill: '#f00', left: 5 });
        // the words are the copy's own, size and place the component's
        expect(parts(out)[1]).toMatchObject({ text: 'Buy', fontSize: 30, left: 9 });
    });

    it('a part taken out of a copy stays out; new parts and parts of its own are there', () => {
        const next = button([...parts(before), part('icon')]);
        const own = button([part('box'), part('mine')], { componentId: 'c' });
        expect(parts(mergeInstance(before, next, own)).map((p) => p.componentPart)).toEqual([
            'box',
            'icon',
            'mine',
        ]);
    });

    it('a part removed from the component is removed from copies', () => {
        expect(parts(mergeInstance(before, button([part('box')]), mine))).toHaveLength(1);
    });

    it('keeps another picture with its measures', () => {
        const pic = (src: string, width: number) => part('p', { type: 'Image', src, width });
        const out = mergeInstance(
            button([pic('a', 10)]),
            button([pic('a', 20)]),
            button([pic('mine', 99)]),
        );
        expect(parts(out)[0]).toMatchObject({ src: 'mine', width: 99 });
    });

    it('keeps a copy made larger as a whole', () => {
        const big = { ...mine, scaleX: 2 };
        expect(mergeInstance(before, { ...before, opacity: 0.5 }, big)).toMatchObject({
            scaleX: 2,
            opacity: 0.5,
        });
    });

    it('reset: the component where the copy is', () => {
        const out = plainInstance(before, mine);
        expect(parts(out)[1]!.text).toBe('Button');
        expect(out).toMatchObject({ left: 300, componentId: 'c' });
    });
});

describe('definitions', () => {
    it('has no place or identity, and no copy of itself inside', () => {
        const o = button([part('a', { componentId: 'me' }), part('b', { componentId: 'other' })], {
            left: 50,
            id: 'x',
            linkId: 'l',
            componentId: 'me',
        });
        const def = definitionOf(o, 'me');
        expect(def).toMatchObject({ left: 0, top: 0 });
        expect(def).not.toHaveProperty('id');
        expect(def).not.toHaveProperty('linkId');
        expect(parts(def).map((p) => p.componentId)).toEqual([undefined, 'other']);
    });

    it('gives every part an id, siblings never the same one', () => {
        const o = {
            _objects: [{ componentPart: 'a' }, { componentPart: 'a' }, { _objects: [{}] }],
        } as { _objects: { componentPart?: string; _objects?: { componentPart?: string }[] }[] };
        tagParts(o);
        expect(new Set(o._objects.map((p) => p.componentPart)).size).toBe(3);
        expect(o._objects[0]!.componentPart).toBe('a');
        expect(o._objects[2]!._objects![0]!.componentPart).toBeTruthy();
    });

    it('finds copies inside groups and leaves the rest alone', () => {
        const page = { objects: [part('x'), button([part('y', { componentId: 'c' })])] };
        expect(countInstances(page, 'c')).toBe(1);
        const out = mapInstances(page, 'c', (m) => ({ ...m, fill: 'new' }));
        expect(parts(parts(out)[1]!)[0]!.fill).toBe('new');
        expect(parts(out)[0]).toBe(page.objects[0]);
        expect(mapInstances(page, 'nobody', () => ({}))).toBe(page);
    });

    it('reads only components from a file', () => {
        const good = { id: 'a', name: 'A', json: { type: 'Rect' } };
        expect(parseComponents([good, null, { id: 1 }, { id: 'b', name: 'B', json: {} }])).toEqual([
            good,
        ]);
        expect(parseComponents('x')).toEqual([]);
    });
});
