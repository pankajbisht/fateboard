/** Pictures from outside the app: Ctrl+V (the `paste` event) and files dropped on the editor. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useStore } from '@store';
import { importFile } from '@/feature/import';
import { createFakeCanvas } from '@/test/fakeCanvas';
import { markBoardCopy, resetBoardCopyMark } from '@/lib/clipboard/systemClip';
import { useBoardFiles } from '../useBoardFiles';

vi.mock('@/feature/import', () => ({ importFile: vi.fn(() => Promise.resolve()) }));

const png = (name = 'shot.png') => new File(['x'], name, { type: 'image/png' });
const wrapperEl = document.createElement('div');
const canvas = Object.assign(createFakeCanvas(), {
    wrapperEl,
    getVpCenter: () => ({ x: 100, y: 100 }),
    getScenePoint: () => ({ x: 7, y: 9 }),
    getObjects: () => [{}],
});
const runCommand = vi.fn();
const confirmDialog = vi.fn(() => Promise.resolve(true));
let before: ReturnType<typeof useStore.getState>;
const patch = (state: object) => useStore.setState(state as never);

const fire = (type: string, target: EventTarget, payload: object) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, payload);
    target.dispatchEvent(e);
    return e;
};
const paste = (files: File[], target: EventTarget = document.body) =>
    fire('paste', target, { clipboardData: { files, getData: () => '' } });
const drop = (files: File[], target: EventTarget) =>
    fire('drop', target, { dataTransfer: { files, types: ['Files'] } });

beforeEach(() => {
    before = { ...useStore.getState() };
    document.body.append(wrapperEl);
    resetBoardCopyMark();
    vi.mocked(importFile).mockClear();
    runCommand.mockClear();
    confirmDialog.mockClear().mockResolvedValue(true);
    patch({ canvas, runCommand, confirmDialog, clipboard: null, pages: [] });
    renderHook(() => useBoardFiles());
});
afterEach(() => {
    cleanup();
    useStore.setState(before, true);
    document.body.innerHTML = '';
});

describe('paste', () => {
    it('puts a copied picture in the middle of the view', async () => {
        const e = paste([png()]);
        expect(e.defaultPrevented).toBe(true);
        await vi.waitFor(() => expect(importFile).toHaveBeenCalledTimes(1));
        expect(vi.mocked(importFile).mock.calls[0][2]).toEqual({ x: 100, y: 100 });
        expect(runCommand).not.toHaveBeenCalled();
    });

    it('pastes the board copy when that is the newest one, even with a picture on the clipboard', async () => {
        patch({ clipboard: {} });
        await markBoardCopy(); // jsdom refuses the write: the board copy wins
        paste([png()]);
        expect(runCommand).toHaveBeenCalledWith('paste');
        expect(importFile).not.toHaveBeenCalled();
    });

    it('leaves a paste in a text field and a paste of nothing to the browser', () => {
        const input = document.createElement('input');
        document.body.append(input);
        expect(paste([png()], input).defaultPrevented).toBe(false);
        expect(paste([]).defaultPrevented).toBe(false);
        expect(importFile).not.toHaveBeenCalled();
        expect(runCommand).not.toHaveBeenCalled();
    });
});

describe('drop', () => {
    it('places every file at the pointer, each a step further', async () => {
        expect(drop([png('a.png'), png('b.png')], wrapperEl).defaultPrevented).toBe(true);
        await vi.waitFor(() => expect(importFile).toHaveBeenCalledTimes(2));
        expect(vi.mocked(importFile).mock.calls.map((c) => c[2])).toEqual([
            { x: 7, y: 9 },
            { x: 31, y: 33 },
        ]);
    });

    it('asks before a project replaces the board, and No keeps it', async () => {
        confirmDialog.mockResolvedValue(false);
        drop([new File(['{}'], 'old.fateboard')], wrapperEl);
        await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalled());
        expect(importFile).not.toHaveBeenCalled();
    });

    it('never touches a drag that carries no files (page and layer rows)', () => {
        const e = fire('drop', wrapperEl, { dataTransfer: { files: [], types: ['text/plain'] } });
        expect(e.defaultPrevented).toBe(false);
    });
});
