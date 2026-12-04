import { afterEach, describe, expect, it, vi } from 'vitest';
import { uiPrefsStorage } from '@/lib/storage';
import { DEFAULT_SPRAY_STYLE } from '@/store/sprayStyle';
import { loadToolPrefs, watchToolPrefs } from '../paintTools/toolPrefs';

afterEach(() => {
    uiPrefsStorage.save('paintTools', undefined);
    vi.useRealTimers();
});

describe('paint tool settings survive a reload (BUG-222)', () => {
    it('reads saved settings through the sanitizers and drops junk', () => {
        uiPrefsStorage.save('paintTools', {
            sprayStyle: { size: 123, mode: 'not-a-mode' },
            stampOverrides: {
                'pencil-hb': { hardness: 9, tip: 'round', nonsense: 1 },
                ['x'.repeat(100)]: {},
            },
        });
        const p = loadToolPrefs();
        expect(p.sprayStyle).toEqual({ ...DEFAULT_SPRAY_STYLE, size: 123 });
        expect(p.stampOverrides).toEqual({ 'pencil-hb': { hardness: 1, tip: 'round' } });
    });

    it('saves shortly after a change, not on unrelated state', () => {
        vi.useFakeTimers();
        let listener: (n: never, p: never) => void = () => {};
        watchToolPrefs({ subscribe: (fn) => (listener = fn as never) });
        const base = loadToolPrefs();
        const save = vi.spyOn(uiPrefsStorage, 'save');
        listener({ ...base, zoom: 2 } as never, base as never);
        vi.advanceTimersByTime(1000);
        expect(save).not.toHaveBeenCalled();
        listener({ ...base, sprayStyle: { ...base.sprayStyle, size: 50 } } as never, base as never);
        vi.advanceTimersByTime(1000);
        expect(save).toHaveBeenCalledWith(
            'paintTools',
            expect.objectContaining({ sprayStyle: expect.objectContaining({ size: 50 }) }),
        );
    });
});
