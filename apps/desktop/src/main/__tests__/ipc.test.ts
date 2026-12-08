import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecentFile } from '../files';
import { CHANNELS, registerIpc } from '../ipc';

const dir = mkdtempSync(path.join(tmpdir(), 'fateboard-ipc-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Handler = (event: unknown, ...args: unknown[]) => unknown;
const APP = { senderFrame: { url: 'app://fateboard/draw' } };
const EVIL = { senderFrame: { url: 'https://evil.example/' } };

function setup() {
    const handlers = new Map<string, Handler>();
    const sent: [string, unknown][] = [];
    let recent: RecentFile[] = [];
    const window = {
        isDestroyed: () => false,
        setTitle: vi.fn(),
        setDocumentEdited: vi.fn(),
        webContents: { send: (channel: string, value: unknown) => sent.push([channel, value]) },
    };
    const dialog = { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() };
    const askAi = vi.fn(() => Promise.resolve({ ok: true as const, value: '{}' }));
    const bridge = registerIpc({
        ipcMain: { handle: (c: string, h: Handler) => handlers.set(c, h) } as never,
        dialog: dialog as never,
        window: () => window as never,
        recent: { load: () => recent, save: (l) => (recent = l) },
        addRecentDocument: vi.fn(),
        askAi,
    });
    const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(APP, ...args);
    return { handlers, sent, dialog, window, bridge, call, askAi, recent: () => recent };
}

const bytes = (text: string) => new TextEncoder().encode(text).buffer;

describe('desktop bridge handlers', () => {
    let h: ReturnType<typeof setup>;
    beforeEach(() => {
        h = setup();
    });

    it('refuses every call that is not from the app page', async () => {
        for (const channel of [CHANNELS.open, CHANNELS.save, CHANNELS.recent, CHANNELS.title])
            await expect(
                Promise.resolve().then(() => h.handlers.get(channel)!(EVIL, {})),
            ).rejects.toThrow(/refused/);
    });

    it('hands a local AI request on from the app page only', async () => {
        await expect(
            Promise.resolve().then(() => h.handlers.get(CHANNELS.localAi)!(EVIL, {})),
        ).rejects.toThrow(/refused/);
        expect(h.askAi).not.toHaveBeenCalled();
        expect(await h.call(CHANNELS.localAi, { prompt: 'x' })).toEqual({ ok: true, value: '{}' });
        expect(h.askAi).toHaveBeenCalledWith({ prompt: 'x' });
    });

    it('Save asks where when the page names no file it opened, then saves in place', async () => {
        const target = path.join(dir, 'plan');
        h.dialog.showSaveDialog.mockResolvedValue({ canceled: false, filePath: target });
        const saved = (await h.call(CHANNELS.save, {
            bytes: bytes('A'),
            suggestedName: 'x',
            path: null,
        })) as {
            path: string;
        };
        expect(saved.path).toBe(`${target}.fateboard`);
        expect(readFileSync(saved.path, 'utf8')).toBe('A');
        expect(h.recent().map((f) => f.path)).toEqual([saved.path]);

        h.dialog.showSaveDialog.mockClear();
        await h.call(CHANNELS.save, { bytes: bytes('B'), suggestedName: 'x', path: saved.path });
        expect(h.dialog.showSaveDialog).not.toHaveBeenCalled();
        expect(readFileSync(saved.path, 'utf8')).toBe('B');
    });

    it('never writes a path the user did not pick', async () => {
        const elsewhere = path.join(dir, 'never.fateboard');
        h.dialog.showSaveDialog.mockResolvedValue({ canceled: true });
        expect(
            await h.call(CHANNELS.save, { bytes: bytes('x'), suggestedName: 'x', path: elsewhere }),
        ).toBeNull();
        expect(() => readFileSync(elsewhere)).toThrow();
        await expect(
            Promise.resolve().then(() => h.call(CHANNELS.save, { bytes: 'not bytes' })),
        ).rejects.toThrow(/refused/);
    });

    it('never saves in place over an opened file that is not a board', async () => {
        const p = path.join(dir, 'photo.png');
        writeFileSync(p, 'picture');
        h.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [p] });
        await h.call(CHANNELS.open);
        h.dialog.showSaveDialog.mockResolvedValue({ canceled: true });
        expect(
            await h.call(CHANNELS.save, { bytes: bytes('x'), suggestedName: 'x', path: p }),
        ).toBeNull();
        expect(h.dialog.showSaveDialog).toHaveBeenCalled();
        expect(readFileSync(p, 'utf8')).toBe('picture');
    });

    it('opens the picked file, and recent files only from the list', async () => {
        const p = path.join(dir, 'open.fateboard');
        writeFileSync(p, 'hi');
        h.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [p] });
        const file = (await h.call(CHANNELS.open)) as { name: string; bytes: ArrayBuffer };
        expect(file.name).toBe('open.fateboard');
        expect(await h.call(CHANNELS.recent)).toEqual([{ name: 'open.fateboard', path: p }]);
        expect(await h.call(CHANNELS.openRecent, '/etc/passwd')).toBeNull();
        expect(((await h.call(CHANNELS.openRecent, p)) as { name: string }).name).toBe(
            'open.fateboard',
        );
        h.dialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
        expect(await h.call(CHANNELS.open)).toBeNull();
    });

    it('title and dirty flag reach the window', async () => {
        await h.call(CHANNELS.title, 'plan — Fateboard');
        expect(h.window.setTitle).toHaveBeenCalledWith('plan — Fateboard');
        await h.call(CHANNELS.dirty, true);
        expect(h.bridge.isDirty()).toBe(true);
        await h.call(CHANNELS.dirty, 'yes');
        expect(h.bridge.isDirty()).toBe(false);
    });

    it('a file opened from the OS waits until the page listens', async () => {
        const p = path.join(dir, 'os.fateboard');
        writeFileSync(p, 'os');
        await h.bridge.openFromOs(p);
        expect(h.sent).toEqual([]);
        await h.call(CHANNELS.ready);
        expect(h.sent.map(([c]) => c)).toEqual([CHANNELS.openFile]);
        await h.bridge.openFromOs(path.join(dir, 'missing.fateboard')); // logged, never thrown
    });

    it('relays an MCP tool call to the page and returns its answer', async () => {
        await expect(h.bridge.askPage('get_board', {})).rejects.toThrow(/no board/);
        await h.call(CHANNELS.ready);
        const answer = h.bridge.askPage('get_board', {});
        const [, req] = h.sent.at(-1) as [string, { id: string; tool: string }];
        expect(req.tool).toBe('get_board');
        await h.call(CHANNELS.toolResult, { id: req.id, ok: true, value: { objects: [] } });
        await expect(answer).resolves.toEqual({ objects: [] });

        const failing = h.bridge.askPage('add_diagram', {});
        const [, again] = h.sent.at(-1) as [string, { id: string }];
        await h.call(CHANNELS.toolResult, { id: again.id, ok: false, error: 'no nodes' });
        await expect(failing).rejects.toThrow('no nodes');
        await h.call(CHANNELS.toolResult, { id: 'unknown', ok: true }); // ignored
    });

    it('a page that reloads must listen again', async () => {
        await h.call(CHANNELS.ready);
        h.bridge.pageGone();
        await expect(h.bridge.askPage('get_board', {})).rejects.toThrow(/no board/);
    });
});
