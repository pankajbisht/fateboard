import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearErrorLog, readErrorLog, recordError } from '../errorLog';
import { createErrorLogStorage } from '@/lib/storage/errorLogStorage';
import { createMemorySyncStore } from '@/lib/storage';

afterEach(() => clearErrorLog());

describe('local error log', () => {
    it('records the message and stack, and counts a repeat instead of adding it', () => {
        const err = new Error('boom');
        recordError('error', [err]);
        recordError('error', [err]);
        recordError('console', ['[canvas] failed', new Error('disk full')]);
        const log = readErrorLog();
        expect(log).toHaveLength(2);
        expect(log[0]).toMatchObject({ kind: 'error', message: 'boom', count: 2 });
        expect(log[0].stack).toContain('boom');
        expect(log[1].message).toBe('disk full [canvas] failed');
    });

    it('keeps the last 100 and clips long text', () => {
        for (let i = 0; i < 130; i++) recordError('rejection', [`reason ${i}`]);
        recordError('console', ['x'.repeat(5000)]);
        const log = readErrorLog();
        expect(log).toHaveLength(100);
        expect(log.at(-1)!.message.length).toBeLessThanOrEqual(2001);
    });

    it('never throws on odd values', () => {
        const loop: Record<string, unknown> = {};
        loop.self = loop;
        expect(() => recordError('console', [loop, undefined, 1n])).not.toThrow();
        vi.restoreAllMocks();
    });
});

describe('error log storage', () => {
    it('reads back only valid entries', () => {
        const mem = createMemorySyncStore();
        const s = createErrorLogStorage(() => mem);
        s.save([{ at: 'now', kind: 'error', message: 'm', route: '/', count: 1 }]);
        mem.set('fateboard-error-log', [
            ...(mem.get('fateboard-error-log') as unknown[]),
            { kind: 'x' },
        ]);
        expect(s.load()).toEqual([
            { at: 'now', kind: 'error', message: 'm', route: '/', count: 1 },
        ]);
    });
});
