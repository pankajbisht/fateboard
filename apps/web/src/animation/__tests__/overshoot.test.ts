// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { Rect, type Canvas } from 'fabric';
import { applyTracksAt, sampleTrack, type Track } from '../engine';

const shrink: Track = {
    objectId: 'a',
    label: 'Box',
    rest: { left: 0, top: 0, scaleX: 0.2, scaleY: 0.2, angle: 0, skewX: 0, skewY: 0, opacity: 1 },
    keyframes: [
        { id: 'k1', time: 0, props: { scaleX: 0.2, scaleY: 0.2 }, easing: 'spring' },
        { id: 'k2', time: 1000, props: { scaleX: 0, scaleY: 0 }, easing: 'linear' },
    ],
};

describe('an overshooting shrink (BUG-251)', () => {
    it('never mirrors the object', () => {
        const r = new Rect({ width: 10, height: 10 });
        (r as Rect & { animId?: string }).animId = 'a';
        const canvas = { getObjects: () => [r] } as unknown as Canvas;
        for (let t = 0; t <= 1000; t += 10) {
            applyTracksAt(canvas, { a: shrink }, t, false);
            expect([r.flipX, r.flipY]).toEqual([false, false]);
        }
    });
});

describe('sampling allocations (BUG-249)', () => {
    it('indexes the keys of a track once, not on every frame', () => {
        const track: Track = { ...shrink, keyframes: [...shrink.keyframes] };
        sampleTrack(track, 0);
        const filter = vi.spyOn(track.keyframes, 'filter');
        for (let t = 0; t < 1000; t += 16) sampleTrack(track, t);
        expect(filter).not.toHaveBeenCalled();
    });
});
