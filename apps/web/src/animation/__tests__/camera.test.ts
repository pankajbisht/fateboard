// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cameraAt, normalizeCamera } from '../camera';
import { dataUrlBytes, dataUrlSize, parseAudioClips } from '../audio/audioClip';
import { sceneFrames, scenesAudio } from '../exportScenes';

describe('camera move (F4 8b)', () => {
    it('normalizes what was saved', () => {
        expect(normalizeCamera({ kind: 'zoom-in', amount: 5, shake: -1 })).toEqual({
            kind: 'zoom-in',
            amount: 1,
            shake: 0,
        });
        expect(normalizeCamera('x').kind).toBe('none');
    });

    it('zooms in from 1 to 1 + amount, out the other way', () => {
        const m = { kind: 'zoom-in' as const, amount: 0.5, shake: 0 };
        expect(cameraAt(m, 0).zoom).toBe(1);
        expect(cameraAt(m, 1).zoom).toBeCloseTo(1.5);
        expect(cameraAt({ ...m, kind: 'zoom-out' }, 0).zoom).toBeCloseTo(1.5);
    });

    it('pans across while zoomed in, never past the frame', () => {
        const m = { kind: 'pan-right' as const, amount: 1, shake: 0 };
        const start = cameraAt(m, 0);
        const end = cameraAt(m, 1);
        expect(end.x).toBeGreaterThan(start.x);
        for (const v of [start, end]) {
            expect(v.x - 0.5 / v.zoom).toBeGreaterThanOrEqual(-1e-9);
            expect(v.x + 0.5 / v.zoom).toBeLessThanOrEqual(1 + 1e-9);
        }
        expect(cameraAt(null, 0.5)).toEqual({ zoom: 1, x: 0.5, y: 0.5 });
    });
});

describe('audio clips', () => {
    it('keeps only sound data: URLs, clamped', () => {
        const clips = parseAudioClips([
            { id: 'a', src: 'data:audio/wav;base64,AAAA', start: -5, duration: 0, volume: 9 },
            { id: 'b', src: 'https://x/y.mp3' },
            null,
        ]);
        expect(clips).toEqual([
            {
                id: 'a',
                name: 'Sound',
                src: 'data:audio/wav;base64,AAAA',
                start: 0,
                offset: 0,
                duration: 1,
                volume: 1.5,
                muted: false,
            },
        ]);
        expect(dataUrlSize('data:audio/wav;base64,AAAA')).toBe(3);
        expect([...dataUrlBytes('data:audio/wav;base64,AQID')]).toEqual([1, 2, 3]);
    });
});

describe('scenes timeline', () => {
    it('counts frames per page and moves each page sound to its start', () => {
        const scenes = [
            { pageId: 'a', duration: 1000, audio: [] },
            {
                pageId: 'b',
                duration: 500,
                audio: parseAudioClips([{ src: 'data:audio/wav;base64,AA', start: 100 }]),
            },
        ];
        expect(sceneFrames(scenes, 10)).toEqual({ counts: [11, 6], starts: [0, 11], total: 17 });
        expect(scenesAudio(scenes, [0, 11], 10)[0].start).toBe(1200);
    });
});
