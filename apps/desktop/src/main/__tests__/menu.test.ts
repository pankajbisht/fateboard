import { describe, expect, it } from 'vitest';
import { menuTemplate } from '../menu';

const roles = (template: ReturnType<typeof menuTemplate>) => JSON.stringify(template);

describe('menu', () => {
    it('has no menu bar on Windows / Linux in a packaged app', () => {
        expect(menuTemplate('win32', true)).toBeNull();
        expect(menuTemplate('linux', true)).toBeNull();
    });

    it('never ships devtools or reload in a packaged app', () => {
        for (const platform of ['darwin', 'win32', 'linux'] as const) {
            expect(roles(menuTemplate(platform, true))).not.toMatch(/toggleDevTools|reload/i);
        }
        expect(roles(menuTemplate('win32', false))).toContain('toggleDevTools');
    });

    it('leaves undo / redo to the editor on macOS', () => {
        const mac = roles(menuTemplate('darwin', true));
        expect(mac).toContain('appMenu');
        expect(mac).toContain('"copy"');
        expect(mac).not.toMatch(/"undo"|"redo"/);
    });
});
