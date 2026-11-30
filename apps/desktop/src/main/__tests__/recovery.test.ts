import { describe, expect, it } from 'vitest';
import { isCrash, MAX_RELOADS, planReload, RELOAD_WINDOW_MS } from '../recovery';

describe('recovery', () => {
    it('treats every reason except a clean exit as a crash', () => {
        expect(isCrash('crashed')).toBe(true);
        expect(isCrash('oom')).toBe(true);
        expect(isCrash('killed')).toBe(true);
        expect(isCrash('clean-exit')).toBe(false);
    });

    it('reloads up to MAX_RELOADS times per window, then stops', () => {
        let recent: number[] = [];
        for (let i = 0; i < MAX_RELOADS; i += 1) {
            const plan = planReload(recent, 1_000 + i);
            expect(plan.reload).toBe(true);
            recent = plan.recent;
        }
        expect(planReload(recent, 2_000).reload).toBe(false);
    });

    it('forgets reloads older than the window', () => {
        const old = [0, 1, 2];
        const plan = planReload(old, RELOAD_WINDOW_MS + 10);
        expect(plan).toEqual({ reload: true, recent: [RELOAD_WINDOW_MS + 10] });
    });
});
