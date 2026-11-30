import { describe, expect, it } from 'vitest';

import { supportStatus } from '../electron-support.mjs';

describe('electron support', () => {
    it('accepts the latest 3 majors', () => {
        expect(supportStatus('45.5.0', '45.6.1')).toEqual({ supported: true, behind: 0 });
        expect(supportStatus('43.0.0', '45.0.0')).toEqual({ supported: true, behind: 2 });
    });
    it('rejects older majors', () => {
        expect(supportStatus('42.9.9', '45.0.0')).toEqual({ supported: false, behind: 3 });
    });
    it('rejects garbage', () => {
        expect(() => supportStatus('x', '45.0.0')).toThrow();
    });
});
