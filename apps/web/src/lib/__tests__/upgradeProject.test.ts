// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROJECT_MIGRATIONS, upgradeProject } from '../serialization';

afterEach(() => {
    delete PROJECT_MIGRATIONS[1];
    vi.restoreAllMocks();
});

describe('project versions (P10)', () => {
    it('a file from a newer build is refused, not half-loaded', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(upgradeProject('{"version":99,"pages":[]}', 1)).toBeNull();
    });

    it('files from before versioning are version 1; a bare page list becomes { pages }', () => {
        expect(upgradeProject('[{"id":"a"}]', 1)).toEqual({ pages: [{ id: 'a' }] });
        expect(upgradeProject({ pages: [] }, 1)).toEqual({ pages: [] });
    });

    it('runs each upgrade step once, in order; a missing step refuses', () => {
        PROJECT_MIGRATIONS[1] = (doc) => ({ ...doc, version: 2, upgraded: true });
        expect(upgradeProject({ version: 1, pages: [] }, 2)).toEqual({
            version: 2,
            pages: [],
            upgraded: true,
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(upgradeProject({ version: 1, pages: [] }, 3)).toBeNull();
        expect(() => upgradeProject('{oops', 1)).toThrow();
    });
});
