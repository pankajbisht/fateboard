import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    boardCopyIsNewest,
    markBoardCopy,
    pastedPictures,
    resetBoardCopyMark,
} from '../systemClip';

const data = (html = '', files: File[] = []) =>
    ({ getData: () => html, files }) as unknown as DataTransfer;
const MARKED = '<meta charset="utf-8"><span data-fateboard-copy=""></span>';

const write = vi.fn(() => Promise.resolve());
beforeEach(() => {
    resetBoardCopyMark();
    write.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('ClipboardItem', class {});
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true });
});
afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'clipboard');
});

describe('which copy is newer', () => {
    it('nothing copied on the board yet: an outside picture is pasted', () => {
        expect(boardCopyIsNewest(data())).toBe(false);
    });

    it('the mark is still on the system clipboard: the board copy is the newest', async () => {
        await markBoardCopy();
        expect(boardCopyIsNewest(data(MARKED))).toBe(true);
        expect(boardCopyIsNewest(data('<img src="x">'))).toBe(false); // copied outside since
    });

    it('a browser that refuses the mark keeps pasting the board copy', async () => {
        write.mockRejectedValue(new Error('denied'));
        await markBoardCopy();
        expect(boardCopyIsNewest(data('<img src="x">'))).toBe(true);
    });
});

describe('pastedPictures', () => {
    it('keeps pictures, names nameless ones by their type, drops other files', () => {
        const out = pastedPictures(
            data('', [
                new File(['a'], 'shot.PNG', { type: 'image/png' }),
                new File(['b'], 'blob', { type: 'image/jpeg' }),
                new File(['c'], 'notes.txt', { type: 'text/plain' }),
            ]),
        );
        expect(out.map((f) => f.name)).toEqual(['shot.PNG', 'Pasted image.jpg']);
        expect(pastedPictures(null)).toEqual([]);
    });
});
