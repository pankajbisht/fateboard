import { describe, expect, it, vi } from 'vitest';
import { createHarness } from '@/test/sliceHarness';
import { createAudioSlice } from '../createAudioSlice';

const clip = (id: string) => ({
    id,
    name: id,
    src: 'data:audio/wav;base64,AAAA',
    start: 0,
    offset: 0,
    duration: 1000,
    volume: 1,
    muted: false,
});

const setup = () => {
    const persist = vi.fn();
    const showToast = vi.fn();
    const h = createHarness([createAudioSlice as never], { persist, showToast });
    return { h, persist, showToast };
};

describe('audio slice (F4 8a)', () => {
    it('saves nothing for a page without sound, the clips otherwise', () => {
        const { h } = setup();
        expect(h.get().getAudioData()).toEqual({});
        h.get().loadAudioClips([clip('a'), { src: 'https://x' }]);
        expect(h.get().getAudioData()).toEqual({ audio: [clip('a')] });
    });

    it('edits autosave; Remove offers Undo', () => {
        const { h, persist, showToast } = setup();
        h.get().loadAudioClips([clip('a'), clip('b')]);
        h.get().updateAudioClip('a', { volume: 0.5, muted: true });
        expect(h.get().audioClips[0]).toMatchObject({ volume: 0.5, muted: true });
        h.get().removeAudioClip('b');
        expect(h.get().audioClips.map((c: { id: string }) => c.id)).toEqual(['a']);
        expect(persist).toHaveBeenCalledTimes(2);
        showToast.mock.calls[0][0].onAction();
        expect(h.get().audioClips.map((c: { id: string }) => c.id)).toEqual(['a', 'b']);
    });

    it('refuses a file that is not a sound or is too big', async () => {
        const { h, showToast } = setup();
        expect(await h.get().addAudioFile(new File(['x'], 'a.txt', { type: 'text/plain' }))).toBe(
            false,
        );
        const big = new File([new Uint8Array(16 * 1024 * 1024)], 'b.wav', { type: 'audio/wav' });
        expect(await h.get().addAudioFile(big)).toBe(false);
        expect(showToast).toHaveBeenCalledTimes(2);
    });
});
