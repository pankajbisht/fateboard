import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
    MAX_RECENT,
    addRecent,
    fileFromArgv,
    isDevicePath,
    isOpenablePath,
    parseRecent,
    readBoardFile,
    safeFileName,
    withBoardExtension,
    writeAtomic,
} from '../files';

const dir = mkdtempSync(path.join(tmpdir(), 'fateboard-files-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('board files', () => {
    it('opens boards and pictures only', () => {
        for (const ok of ['a.fateboard', 'b.JSON', 'c.png', 'd.jpeg', 'e.webp', 'f.svg'])
            expect(isOpenablePath(ok)).toBe(true);
        for (const no of ['a.exe', 'b.fateboard.exe', 'notes.txt', 'noext'])
            expect(isOpenablePath(no)).toBe(false);
    });

    it('gives saved boards their extension once', () => {
        expect(withBoardExtension('/x/board')).toBe('/x/board.fateboard');
        expect(withBoardExtension('/x/board.FATEBOARD')).toBe('/x/board.FATEBOARD');
    });

    it('turns a suggested name into a plain file name (no folders, no odd characters)', () => {
        expect(safeFileName('../../etc/passwd')).toBe('passwd.fateboard');
        expect(safeFileName('my:board*?\u0001')).toBe('myboard.fateboard');
        expect(safeFileName(42)).toBe('drawing.fateboard');
        expect(safeFileName('')).toBe('drawing.fateboard');
    });

    it('keeps the newest recent boards first, each once, at most ten', () => {
        let list = [{ name: 'a', path: '/a.fateboard' }];
        list = addRecent(list, { name: 'b', path: '/b.fateboard' });
        list = addRecent(list, { name: 'a', path: '/a.fateboard' });
        expect(list.map((f) => f.path)).toEqual(['/a.fateboard', '/b.fateboard']);
        for (let i = 0; i < 20; i++)
            list = addRecent(list, { name: `${i}`, path: `/${i}.fateboard` });
        expect(list).toHaveLength(MAX_RECENT);
    });

    it('reads back only valid recent entries', () => {
        expect(parseRecent('nope')).toEqual([]);
        expect(
            parseRecent([
                { name: 'a', path: '/a.fateboard' },
                { name: 1 },
                { name: 'x', path: '/x.exe' },
            ]),
        ).toEqual([{ name: 'a', path: '/a.fateboard' }]);
    });

    it('finds the board a launch names (not its switches)', () => {
        expect(fileFromArgv(['app', '--flag', '/b/plan.fateboard'])).toBe('/b/plan.fateboard');
        expect(fileFromArgv(['app', '--x.fateboard'])).toBeNull();
        expect(fileFromArgv(['app'])).toBeNull();
    });

    it('writes atomically and reads the bytes back', async () => {
        const p = path.join(dir, 'one.fateboard');
        await writeAtomic(p, new TextEncoder().encode('hello'));
        expect(readFileSync(p, 'utf8')).toBe('hello');
        expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
        const file = await readBoardFile(p);
        expect(file.name).toBe('one.fateboard');
        expect(new TextDecoder().decode(file.bytes)).toBe('hello');
    });

    it('keeps the replaced board as .bak when asked', async () => {
        const p = path.join(dir, 'two.fateboard');
        await writeAtomic(p, new TextEncoder().encode('first'), { backup: true });
        expect(existsSync(`${p}.bak`)).toBe(false);
        await writeAtomic(p, new TextEncoder().encode('second'), { backup: true });
        expect(readFileSync(p, 'utf8')).toBe('second');
        expect(readFileSync(`${p}.bak`, 'utf8')).toBe('first');
    });

    it('leaves no temporary file when the write cannot finish', async () => {
        const p = path.join(dir, 'folder.fateboard');
        mkdirSync(p);
        await expect(writeAtomic(p, new Uint8Array(1))).rejects.toThrow();
        expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    });

    it('refuses Windows device paths', async () => {
        for (const p of ['\\\\.\\pipe\\x.json', '\\\\?\\C:\\a.fateboard', '//./x.png']) {
            expect(isDevicePath(p)).toBe(true);
            await expect(readBoardFile(p)).rejects.toThrow(/cannot be opened/);
        }
        expect(isDevicePath('C:\\a.fateboard')).toBe(false);
        expect(isDevicePath('/home/a.fateboard')).toBe(false);
    });

    it('refuses to read a file it cannot open', async () => {
        const p = path.join(dir, 'x.exe');
        writeFileSync(p, 'x');
        await expect(readBoardFile(p)).rejects.toThrow(/cannot be opened/);
        expect(existsSync(p)).toBe(true);
    });
});
