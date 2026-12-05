// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
    celFilter,
    celSpans,
    celTime,
    exposeOn,
    exposedCel,
    exposedIndex,
    normalizeCels,
    placeCel,
    setCelLength,
    setCelTime,
    snapFrame,
    type Cel,
} from '../cels';
import {
    isFlattenable,
    makeLayer,
    mergeTarget,
    normalizeLayers,
    type DocLayer,
} from '../docLayers';

const cels: Cel[] = [
    { id: 'a', time: 0 },
    { id: 'b', time: 100 },
    { id: 'c', time: 300 },
];

describe('cel list', () => {
    it('normalizes: unique ids and times, whole ms ≥ 0, by time; no list = not a cel layer', () => {
        expect(normalizeCels(undefined)).toBeUndefined();
        expect(normalizeCels('x')).toBeUndefined();
        expect(normalizeCels([])).toEqual([]);
        expect(
            normalizeCels([
                { id: 'b', time: 200.4 },
                { id: 'a', time: 0 },
                { id: 'a', time: 50 }, // same id
                { id: 'c', time: 200 }, // same time
                { id: 'd', time: -1 },
                { id: '', time: 5 },
                { id: 'e', time: Number.NaN },
                null,
            ]),
        ).toEqual([
            { id: 'a', time: 0 },
            { id: 'b', time: 200 },
        ]);
    });

    it('the exposed drawing is the last one started; none before the first', () => {
        expect(exposedIndex(cels, 0)).toBe(0);
        expect(exposedIndex(cels, 99)).toBe(0);
        expect(exposedIndex(cels, 99.6)).toBe(1); // half a ms of slack for a playing clock
        expect(exposedIndex(cels, 299)).toBe(1);
        expect(exposedCel(cels, 5000)?.id).toBe('c'); // the last one holds to the end
        expect(exposedCel([{ id: 'x', time: 200 }], 100)).toBeNull();
        expect(exposedCel([], 100)).toBeNull();
    });

    it('spans run to the next start, the last to the end', () => {
        expect(celSpans(cels, 1000).map((s) => [s.start, s.end])).toEqual([
            [0, 100],
            [100, 300],
            [300, 1000],
        ]);
    });

    it('snaps to the frame grid in whole ms', () => {
        expect(snapFrame(50, 24)).toBe(42);
        expect(snapFrame(-10, 24)).toBe(0);
    });
});

describe('editing drawings', () => {
    it('a new drawing mid-hold splits the hold, nothing moves', () => {
        const { cel, cels: next } = placeCel(cels, 200, 80, 'n');
        expect(cel).toEqual({ id: 'n', time: 200 });
        expect(next.map((c) => `${c.id}@${c.time}`)).toEqual(['a@0', 'b@100', 'n@200', 'c@300']);
        expect(placeCel([{ id: 'x', time: 100 }], 40, 80, 'n').cels[0]).toEqual({
            id: 'n',
            time: 40,
        });
    });

    it('a new drawing on a drawing start goes right after it; the later ones move by the hold', () => {
        const { cel, cels: next } = placeCel(cels, 100, 80, 'n');
        expect(cel.time).toBe(300);
        expect(next.map((c) => `${c.id}@${c.time}`)).toEqual(['a@0', 'b@100', 'n@300', 'c@380']);
        // on the last one: one hold after it
        expect(placeCel(cels, 300, 80, 'n').cel.time).toBe(380);
    });

    it('lengthening a drawing moves the ones after it; never below one frame; the last one is open', () => {
        const longer = setCelLength(cels, 'a', 250, 40);
        expect(longer.map((c) => c.time)).toEqual([0, 250, 450]);
        expect(setCelLength(cels, 'b', 0, 40).map((c) => c.time)).toEqual([0, 100, 140]);
        expect(setCelLength(cels, 'c', 500, 40)).toBe(cels);
        expect(setCelLength(cels, 'nope', 500, 40)).toBe(cels);
    });

    it('expose on: every drawing the same length from the first start', () => {
        expect(
            exposeOn([{ id: 'a', time: 50 }, ...cels.slice(1)], 83.33).map((c) => c.time),
        ).toEqual([50, 133, 217]);
        expect(exposeOn([], 10)).toEqual([]);
    });
});

describe('exposure filter', () => {
    const layers: DocLayer[] = [
        makeLayer({ name: 'bg' }, 'bg'),
        makeLayer({ name: 'ink', cels }, 'ink'),
        makeLayer({ name: 'copy', cels: [{ id: 'a', time: 200 }] }, 'copy'),
    ];
    const o = (layerId: string, celId?: string) => ({ layerId, celId });

    it('hides the drawings that are not exposed, per layer; other objects always show', () => {
        const hide = celFilter(layers, 150)!;
        expect(hide(o('ink', 'b'))).toBe(false);
        expect(hide(o('ink', 'a'))).toBe(true);
        expect(hide(o('ink', 'c'))).toBe(true);
        expect(hide(o('ink'))).toBe(false); // no drawing: always shown
        expect(hide(o('ink', 'zzz'))).toBe(false); // not a drawing of this layer
        expect(hide(o('bg', 'a'))).toBe(false); // not a cel layer
        // the same cel id on another layer is that layer's own drawing (nothing exposed there yet)
        expect(hide(o('copy', 'a'))).toBe(true);
    });

    it('is null without cel layers, and built once per exposure', () => {
        expect(celFilter([makeLayer({ name: 'x' })], 0)).toBeNull();
        expect(celFilter(layers, 120)).toBe(celFilter(layers, 150));
        expect(celFilter(layers, 120)).not.toBe(celFilter(layers, 320));
    });

    it('the canvas clock: last time posed, 0 before', () => {
        const c = {};
        expect(celTime(c)).toBe(0);
        setCelTime(c, 420);
        expect(celTime(c)).toBe(420);
    });
});

describe('cel layers in the layer model', () => {
    it('keeps a valid cel list on leaf layers only', () => {
        const [leaf, folder, plain] = normalizeLayers([
            { id: 'l', name: 'Ink', cels: [{ id: 'a', time: 10 }] },
            { id: 'f', name: 'F', kind: 'folder', cels: [{ id: 'a', time: 10 }] },
            { id: 'p', name: 'P' },
        ]);
        expect(leaf.cels).toEqual([{ id: 'a', time: 10 }]);
        expect('cels' in folder).toBe(false);
        expect('cels' in plain).toBe(false);
    });

    it('a frame-by-frame layer never merges down, nor into; flatten leaves it alone', () => {
        const layers = [
            makeLayer({ name: 'a' }, 'a'),
            makeLayer({ name: 'ink', cels }, 'ink'),
            makeLayer({ name: 'b' }, 'b'),
        ];
        expect(mergeTarget(layers, 'ink')).toBeNull();
        expect(mergeTarget(layers, 'b')).toBeNull();
        expect(isFlattenable(layers, 'ink')).toBe(false);
        expect(isFlattenable(layers, 'a')).toBe(true);
    });
});
