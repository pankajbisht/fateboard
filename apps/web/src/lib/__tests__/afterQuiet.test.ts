// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterQuiet } from '../afterQuiet';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('afterQuiet (BUG-150)', () => {
    it('waits for the delay and then for an idle moment', () => {
        let idle: () => void = () => {};
        vi.stubGlobal('requestIdleCallback', (cb: () => void) => ((idle = cb), 1));
        const task = vi.fn();
        afterQuiet(task, 500);
        vi.advanceTimersByTime(500);
        expect(task).not.toHaveBeenCalled();
        idle();
        expect(task).toHaveBeenCalledTimes(1);
    });

    it('runs after the delay where idle callbacks do not exist, unless called off', () => {
        vi.stubGlobal('requestIdleCallback', undefined);
        const task = vi.fn();
        afterQuiet(task, 500)();
        vi.advanceTimersByTime(600);
        expect(task).not.toHaveBeenCalled();
        afterQuiet(task, 500);
        vi.advanceTimersByTime(500);
        expect(task).toHaveBeenCalledTimes(1);
    });
});
