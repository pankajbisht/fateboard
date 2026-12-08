/**
 * BUG-160 (decision Q13, owner 2026-12-05): a file opened from disk keeps only images that travel with it (`data:`,
 * `blob:`) or come from this site; references to other sites are dropped and counted.
 */
import { describe, expect, it } from 'vitest';
import { dropRemoteRefs, dropRemoteSvgRefs, isLocalSource, isTooDeep } from '../localSources';

const SITE = 'https://www.fateboard.com';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('isLocalSource', () => {
    it('keeps data:, this site’s blob: and files; refuses other sites and other schemes', () => {
        expect(isLocalSource(PNG, SITE)).toBe(true);
        expect(isLocalSource('/template/photo.jpg', SITE)).toBe(true);
        expect(isLocalSource('template/photo.jpg', SITE)).toBe(true);
        expect(isLocalSource(`${SITE}/a.png`, SITE)).toBe(true);
        expect(isLocalSource(`blob:${SITE}/2b3c`, SITE)).toBe(true);
        expect(isLocalSource('https://tracker.example/pixel.gif', SITE)).toBe(false);
        expect(isLocalSource('//tracker.example/pixel.gif', SITE)).toBe(false);
        expect(isLocalSource('blob:https://tracker.example/2b3c', SITE)).toBe(false);
        expect(isLocalSource('javascript:alert(1)', SITE)).toBe(false);
        expect(isLocalSource('file:///etc/passwd', SITE)).toBe(false);
        // the desktop app's own scheme is its site
        expect(isLocalSource('app://fateboard/template/a.jpg', 'app://fateboard')).toBe(true);
        // no origin to compare with: only data:
        expect(isLocalSource('/a.png', '')).toBe(false);
    });
});

describe('dropRemoteRefs (boards and projects)', () => {
    it('drops remote images, pattern fills, backgrounds and audio; keeps the rest', () => {
        const project = {
            app: 'fateboard',
            pages: [
                {
                    id: 'p1',
                    canvasJSON: {
                        objects: [
                            { type: 'Image', src: PNG, left: 1 },
                            { type: 'Image', src: 'https://tracker.example/a.jpg' },
                            {
                                type: 'Rect',
                                fill: { type: 'pattern', source: 'https://x.example/t.png' },
                            },
                            { type: 'Group', objects: [{ type: 'Image', src: '/template/b.jpg' }] },
                        ],
                        backgroundImage: { type: 'Image', src: 'http://evil.example/bg.png' },
                    },
                },
            ],
            audio: {
                clips: [
                    { id: 'a', src: 'https://x.example/song.mp3' },
                    { id: 'b', src: PNG },
                ],
            },
        };
        const { value, dropped } = dropRemoteRefs(project, SITE);
        expect(dropped).toBe(4);
        const page = (value as typeof project).pages[0].canvasJSON;
        expect(page.objects.map((o) => o.type)).toEqual(['Image', 'Rect', 'Group']);
        expect(page.objects[1].fill).toBeNull();
        expect(page.backgroundImage).toBeNull();
        expect((value as typeof project).audio.clips.map((c) => c.id)).toEqual(['b']);
        // the input is not changed
        expect(project.pages[0].canvasJSON.objects).toHaveLength(4);
    });

    it('a file with nothing remote comes back equal, with nothing dropped', () => {
        const board = {
            objects: [
                { type: 'Image', src: PNG },
                { type: 'Path', path: [['M', 0, 0]] },
            ],
        };
        expect(dropRemoteRefs(board, SITE)).toEqual({ value: board, dropped: 0 });
    });
});

describe('dropRemoteSvgRefs', () => {
    const svg = (body: string) =>
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`;

    it('removes remote images and external uses, keeps embedded images and local references', () => {
        const { text, dropped } = dropRemoteSvgRefs(
            svg(
                `<image href="https://tracker.example/p.gif"/><image xlink:href="${PNG}"/>` +
                    `<use href="https://x.example/s.svg#a"/><use href="#local"/><rect id="local"/>`,
            ),
            SITE,
        );
        expect(dropped).toBe(2);
        expect(text).not.toContain('tracker.example');
        expect(text).not.toContain('x.example');
        expect(text).toContain(PNG);
        expect(text).toContain('href="#local"');
    });

    it('turns remote CSS url() into none and drops @import; keeps url(#gradient)', () => {
        const { text, dropped } = dropRemoteSvgRefs(
            svg(
                `<style>@import url(https://x.example/a.css); .a { fill: url(https://x.example/i.png) }</style>` +
                    `<rect style="fill: url('https://x.example/j.png')"/><rect fill="url(#g)"/>`,
            ),
            SITE,
        );
        expect(dropped).toBe(3);
        expect(text).not.toContain('x.example');
        expect(text).toContain('url(#g)');
    });

    it('leaves a clean or unreadable file exactly as it was', () => {
        const clean = svg('<rect width="4" height="4"/>');
        expect(dropRemoteSvgRefs(clean, SITE)).toEqual({ text: clean, dropped: 0 });
        expect(dropRemoteSvgRefs('not svg <', SITE)).toEqual({ text: 'not svg <', dropped: 0 });
    });
});

describe('isTooDeep', () => {
    it('finds JSON nested past the limit without overflowing', () => {
        expect(isTooDeep({ a: [{ b: 1 }] }, 3)).toBe(false);
        expect(isTooDeep({ a: [{ b: {} }] }, 3)).toBe(true);
        const deep = JSON.parse('['.repeat(100_000) + ']'.repeat(100_000));
        expect(isTooDeep(deep)).toBe(true);
    });
});
