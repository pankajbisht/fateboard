import { describe, expect, it, vi } from 'vitest';
import type { DesktopBridge } from '../bridge';
import { desktopBridge } from '../bridge';
import { desktopPlatform } from '../desktop';
import { webPlatform } from '../web';

const file = (name: string) => ({ name, path: `/docs/${name}`, bytes: new ArrayBuffer(2) });
const fakeBridge = () =>
    ({
        version: 1,
        openFile: vi.fn(() => Promise.resolve(file('plan.fateboard'))),
        saveFile: vi.fn((r: { path: string | null }) =>
            Promise.resolve({ name: 'plan.fateboard', path: r.path ?? '/docs/new.fateboard' }),
        ),
        recentFiles: vi.fn(() => Promise.resolve([])),
        openRecent: vi.fn(() => Promise.resolve(file('photo.png'))),
        setTitle: vi.fn(),
        setDirty: vi.fn(),
        onOpenFile: vi.fn(() => () => {}),
        onMenuCommand: vi.fn(() => () => {}),
    }) satisfies DesktopBridge;
const req = { bytes: new Uint8Array([1]), suggestedName: 'drawing.fateboard', type: 'x' };

describe('platform port (DESKTOP.md D0)', () => {
    it('finds the desktop bridge only when the shell provides version 1', () => {
        expect(desktopBridge()).toBeNull();
        (globalThis as { fateboard?: unknown }).fateboard = { version: 2, openFile: () => {} };
        expect(desktopBridge()).toBeNull();
        (globalThis as { fateboard?: unknown }).fateboard = fakeBridge();
        expect(desktopBridge()).not.toBeNull();
        delete (globalThis as { fateboard?: unknown }).fateboard;
    });

    it('local AI: only in a desktop shell that has it; a broken bridge gives a typed error', async () => {
        const ask = { system: 's', prompt: 'p', schema: {} };
        expect(webPlatform.can.localAi).toBe(false);
        expect(await webPlatform.askLocalAi(ask)).toMatchObject({ ok: false });
        expect(desktopPlatform(fakeBridge()).can.localAi).toBe(false); // an older shell

        const askLocalAi = vi.fn(() => Promise.resolve({ ok: true as const, value: '{}' }));
        const p = desktopPlatform({ ...fakeBridge(), askLocalAi });
        expect(p.can.localAi).toBe(true);
        expect(await p.askLocalAi(ask)).toEqual({ ok: true, value: '{}' });
        expect(askLocalAi).toHaveBeenCalledWith(ask);

        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        askLocalAi.mockRejectedValueOnce(new Error('refused'));
        expect(await p.askLocalAi(ask)).toMatchObject({ ok: false, error: { code: 'failed' } });
        error.mockRestore();
    });

    it('desktop: Save asks where first, then saves in place; Save As always asks', async () => {
        const b = fakeBridge();
        const p = desktopPlatform(b);
        expect(await p.files.save(req)).toBe(true);
        expect(b.saveFile).toHaveBeenLastCalledWith(expect.objectContaining({ path: null }));
        await p.files.save(req);
        expect(b.saveFile).toHaveBeenLastCalledWith(
            expect.objectContaining({ path: '/docs/new.fateboard' }),
        );
        await p.files.saveAs(req);
        expect(b.saveFile).toHaveBeenLastCalledWith(expect.objectContaining({ path: null }));
        expect(b.setDirty).toHaveBeenCalledWith(false);
        expect(b.setTitle).toHaveBeenCalledWith('plan.fateboard — Fateboard');
    });

    it('desktop: an opened board becomes the file Save writes; a picture or New Board does not', async () => {
        const b = fakeBridge();
        const p = desktopPlatform(b);
        await p.files.open('.fateboard');
        await p.files.save(req);
        expect(b.saveFile).toHaveBeenLastCalledWith(
            expect.objectContaining({ path: '/docs/plan.fateboard' }),
        );
        await p.files.openRecent('/docs/photo.png');
        await p.files.save(req);
        expect(b.saveFile).toHaveBeenLastCalledWith(expect.objectContaining({ path: null }));
        p.files.forget();
        b.saveFile.mockResolvedValueOnce(null as never);
        expect(await p.files.save(req)).toBe(false);
    });

    it('web: saving is a download; nothing desktop-only is offered', async () => {
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        URL.createObjectURL = vi.fn(() => 'blob:x');
        expect(await webPlatform.files.save(req)).toBe(true);
        expect(click).toHaveBeenCalled();
        expect(webPlatform.can).toEqual({
            saveInPlace: false,
            recentFiles: false,
            nativeMenu: false,
            localAi: false,
        });
        expect(await webPlatform.files.recent()).toEqual([]);
        click.mockRestore();
    });
});

describe('web file chooser (BUG-297)', () => {
    it('keeps the input in the page while the chooser is open, then removes it', async () => {
        const clicked: HTMLInputElement[] = [];
        const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
            this: HTMLInputElement,
        ) {
            clicked.push(this);
        });
        const opened = webPlatform.files.open('.png');
        const [input] = clicked;
        expect(input.isConnected).toBe(true);
        input.dispatchEvent(new Event('cancel'));
        expect(await opened).toBeNull();
        expect(input.isConnected).toBe(false);
        click.mockRestore();
    });

    it('a cancel right before the choice does not lose the file', async () => {
        const clicked: HTMLInputElement[] = [];
        const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (
            this: HTMLInputElement,
        ) {
            clicked.push(this);
        });
        const opened = webPlatform.files.open('.png');
        const [input] = clicked;
        const chosen = { name: 'a.png', arrayBuffer: async () => new ArrayBuffer(1) };
        Object.defineProperty(input, 'files', { value: [chosen] });
        input.dispatchEvent(new Event('cancel'));
        input.dispatchEvent(new Event('change'));
        expect(await opened).toMatchObject({ name: 'a.png' });
        click.mockRestore();
    });
});
