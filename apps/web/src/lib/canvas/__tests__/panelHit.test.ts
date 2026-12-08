// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { Point, Rect } from 'fabric';
import { clipToPanel } from '@/store/comicClip';
import { cutAwayByPanel } from '../panelHit';

const rect = (left: number, width: number) =>
    new Rect({ left, top: 0, width, height: 100, strokeWidth: 0, originX: 'left', originY: 'top' });

describe('clicks on content cut to a panel (BUG-278)', () => {
    it('only the part shown in its panel can be hit', () => {
        const panel = Object.assign(rect(0, 100), { panelId: 'left' });
        const scene = rect(0, 300); // wider than its panel
        clipToPanel(scene, panel);
        expect(cutAwayByPanel(scene, new Point(50, 50))).toBe(false);
        expect(cutAwayByPanel(scene, new Point(200, 50))).toBe(true);
        expect(cutAwayByPanel(rect(0, 300), new Point(200, 50))).toBe(false); // not in a panel
    });
});
