import { describe, expect, it } from 'vitest';
import { menuTemplate } from '../menu';

const roles = (template: ReturnType<typeof menuTemplate>) => JSON.stringify(template);

describe('menu', () => {
    it('has only the File menu on Windows / Linux in a packaged app (D3)', () => {
        for (const platform of ['win32', 'linux'] as const) {
            const template = menuTemplate(platform, true)!;
            expect(template.map((m) => m.label)).toEqual(['File']);
        }
    });

    it('File items send the editor command ids; Connect Claude calls its own handler', () => {
        const sent: string[] = [];
        let claude = 0;
        const file = menuTemplate(
            'win32',
            true,
            (id) => sent.push(id),
            () => (claude += 1),
        )![0]!;
        const items = file.submenu as {
            label?: string;
            accelerator?: string;
            click?: () => void;
        }[];
        for (const item of items) item.click?.();
        expect(sent).toEqual(['file.new', 'file.open', 'file.save', 'file.saveAs']);
        expect(claude).toBe(1);
        const keys: Record<string, string | undefined> = {};
        for (const i of items) if (i.label) keys[i.label] = i.accelerator;
        expect(keys).toMatchObject({
            'Open…': 'CmdOrCtrl+O',
            Save: 'CmdOrCtrl+S',
            'Save As…': 'CmdOrCtrl+Shift+S',
        });
    });

    it('macOS gets Open Recent from the OS', () => {
        expect(roles(menuTemplate('darwin', true))).toContain('recentDocuments');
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
