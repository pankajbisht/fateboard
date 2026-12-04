// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PSD_LIMITS, applyMask, blendOf, planPsd, psdProblem, type PsdLayer } from '../psdPlan';

const layer = (name: string, more: PsdLayer = {}): PsdLayer => ({
    ...{ name, left: 0, top: 0, right: 10, bottom: 10 },
    ...more,
});
const psd = (children: PsdLayer[], more = {}) => ({ width: 100, height: 50, children, ...more });

describe('planPsd', () => {
    it('keeps order, folders and what the board knows about a layer', () => {
        const plan = planPsd(
            psd([
                layer('back'),
                layer('folder', {
                    ...{ opened: false, blendMode: 'pass through' },
                    children: [
                        layer('in', { blendMode: 'color burn', opacity: 0.4, clipping: true }),
                    ],
                }),
            ]),
        );
        expect(plan.docLayers.map((l) => l.name)).toEqual(['back', 'folder', 'in']);
        expect(plan.docLayers[1]).toMatchObject({ kind: 'folder', collapsed: true });
        expect(plan.docLayers[2]).toMatchObject({
            ...{ parentId: plan.docLayers[1]!.id, blend: 'color-burn', opacity: 0.4, clip: true },
        });
        expect(plan.pictures.map((p) => p.name)).toEqual(['back', 'in']);
        expect(plan.lost).toEqual([]);
    });

    it('says what is lost', () => {
        const plan = planPsd(
            psd([
                layer('glow', { effects: { outerGlow: {} } }),
                layer('off', { effects: { disabled: true, outerGlow: {} } }),
                layer('curves', { adjustment: { type: 'curves' } }),
                layer('odd', { blendMode: 'vivid light' }),
                layer('empty', { right: 0, bottom: 0 }),
            ]),
        );
        expect(plan.docLayers.map((l) => l.name)).toEqual(['glow', 'off', 'odd']);
        expect(plan.lost).toEqual([
            '1 layer with effects',
            '1 adjustment layer',
            '1 blend mode shown as Normal',
        ]);
    });

    it('knows the blend modes by Photoshop names', () => {
        expect(blendOf('soft light')).toBe('soft-light');
        expect(blendOf('pass through')).toBe('normal');
        expect(blendOf(undefined)).toBe('normal');
        expect(blendOf('hard mix')).toBeNull();
    });
});

describe('psdProblem: sizes are checked before anything is decoded', () => {
    it('opens a normal file', () => expect(psdProblem(psd([layer('a')]))).toBeNull());

    it.each([
        ['a huge page', psd([], { width: 200000 }), /200000/],
        ['16 bits', psd([], { bitsPerChannel: 16 }), /8-bit/],
        ['no size', psd([], { width: 0 }), /no picture size/],
        ['a huge layer', psd([layer('a', { right: 1e6 })]), /larger than/],
        ['a huge mask', psd([layer('a', { mask: { right: 1e6, bottom: 1 } })]), /larger than/],
        [
            'too much together, also in folders',
            psd([
                layer('f', {
                    children: Array.from({ length: 5 }, () =>
                        layer('a', { right: PSD_LIMITS.side, bottom: PSD_LIMITS.side }),
                    ),
                }),
            ]),
            /too large together/,
        ],
        [
            'too many layers',
            psd(Array.from({ length: PSD_LIMITS.layers + 1 }, () => layer('a'))),
            /more than/,
        ],
    ])('refuses %s', (_what, file, says) => expect(psdProblem(file)).toMatch(says));
});

describe('applyMask', () => {
    it('fades what the mask hides, and uses its default color outside', () => {
        const data = new Uint8ClampedArray([9, 9, 9, 200, 9, 9, 9, 200, 9, 9, 9, 200]);
        applyMask(
            { data, width: 3, height: 1, left: 10, top: 5 },
            { data: [128, 128, 128, 255], width: 1, height: 1, left: 11, top: 5 },
            0,
        );
        expect([data[3], data[7], data[11]]).toEqual([0, 100, 0]);
    });
});
