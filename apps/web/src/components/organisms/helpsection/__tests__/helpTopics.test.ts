// @vitest-environment node
/**
 * The Help page must describe the editor that ships. These guards fail when a new panel has no
 * topic, a link points nowhere, or a claim about something that does not exist comes back.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { TIMELINE_LINK_TAB } from '../../animation/timelineKeys';
import { HELP_TOPICS, topicText } from '../helpTopics';

/**
 * The configs are read as text: importing them loads every panel, and each loaded file counts
 * towards the coverage total, which pushed the gate under its limit.
 */
const configSource = (file: string) =>
    readFileSync(resolve(process.cwd(), 'src/components', file), 'utf8')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//'))
        .join('\n');

const panelIds = [
    ...configSource('organisms/editorsidebar/editorsidebar.config.tsx').matchAll(
        /id: '([^']+)'(?:(?!id: ')[\s\S])*?kind: 'panel'/g,
    ),
].map((m) => m[1]!);
const tabIds = [...configSource('config/tabs.config.tsx').matchAll(/^\s*id: '([^']+)'/gm)].map(
    (m) => m[1]!,
);
const allText = HELP_TOPICS.map(topicText).join('\n');
/**
 * Where a PDF really exists (2026-12-03): the scene export (Frame tab), Export › PDF (`PdfExportSection`) and opening one
 * (`feature/import/pdf`). No other topic may promise one (BUG-151).
 */
const WITH_PDF = ['characters', 'export', 'basics'];
const textWithoutPdf = HELP_TOPICS.filter((t) => !WITH_PDF.includes(t.id))
    .map(topicText)
    .join('\n');

describe('help topics', () => {
    it('reads the panel and tab lists from the editor configs', () => {
        expect(panelIds).toEqual([
            'brush',
            'shapes',
            'text',
            'notes',
            'characters',
            'sceneObjects',
            'library',
            'comic',
        ]);
        expect(tabIds).toEqual([
            'pages',
            'layers',
            'appearance',
            'styles',
            'components',
            'templates',
            'fonttemplates',
            'tiling',
            'rotate',
            'symmetry',
            'along-path',
            'filter',
            'fractals',
            'automata',
            'macro',
            'export',
        ]);
    });

    it('has unique ids', () => {
        const ids = HELP_TOPICS.map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it.each(panelIds)('documents the left rail panel "%s"', (id) => {
        expect(HELP_TOPICS.some((t) => t.open?.panel === id)).toBe(true);
    });

    it.each(tabIds)('documents the right dock tab "%s"', (id) => {
        expect(HELP_TOPICS.some((t) => t.open?.tab === id)).toBe(true);
    });

    it('only links to panels and tabs that exist', () => {
        for (const { open } of HELP_TOPICS) {
            if (open?.panel) expect(panelIds).toContain(open.panel);
            // the bottom timeline is opened by `?tab=animate` too (TimelineDock reads it)
            if (open?.tab) expect([...tabIds, TIMELINE_LINK_TAB]).toContain(open.tab);
        }
    });

    it('only relates to topics that exist', () => {
        const ids = new Set(HELP_TOPICS.map((t) => t.id));
        for (const t of HELP_TOPICS) for (const r of t.related ?? []) expect(ids).toContain(r);
    });

    it('explains the real node gestures', () => {
        const node = topicText(HELP_TOPICS.find((t) => t.id === 'node')!);
        for (const gesture of [
            /click a shape or a drawn path/i,
            /drag a node/i,
            /double-click the outline/i,
            /double-click a node/i,
            /alt/i,
            /enter/i,
            /escape/i,
        ]) {
            expect(node).toMatch(gesture);
        }
        expect(node).not.toMatch(/flowchart|mind map|connection handle|new node will be created/i);
    });

    it.each([
        ['a PDF where there is none', /\bpdf\b/i],
        ['an S key for Shapes', /`S`/],
        ['a C key for colors', /`C`/],
        ['the wrong Ungroup key', /mod\+shift\+G/i],
        ['Shift to keep proportions', /shift[^.]*(keep|maintain)[^.]*(proportion|aspect)/i],
    ])('does not promise %s', (_name, claim) => {
        expect(claim.source === '\\bpdf\\b' ? textWithoutPdf : allText).not.toMatch(claim);
    });

    it('explains the PDF where it exists', () => {
        const text = (id: string) => topicText(HELP_TOPICS.find((t) => t.id === id)!);
        expect(text('characters')).toMatch(/\bpdf\b/i);
        expect(text('characters')).toMatch(/Frame tab/);
        // the code behind the two other promises
        expect(text('export')).toMatch(/PDF \(print\).*Vector/);
        expect(configSource('config/tabs.config.tsx')).toContain('<PdfExportSection />');
        expect(text('basics')).toMatch(/opens a PDF/);
        expect(configSource('config/toolbars/fileActions.ts')).toMatch(/OPEN_ACCEPT = '.*\.pdf/);
    });

    it('documents the real keys of the Pen, Pencil and Laser pointer', () => {
        const topic = (id: string) => topicText(HELP_TOPICS.find((t) => t.id === id)!);
        expect(topic('pen')).toMatch(/`P`/);
        expect(topic('pencil')).toMatch(/`shift\+P`/);
        expect(topic('laser')).toMatch(/`K`/);
    });
});

describe('Help keys follow the platform', () => {
    it('no topic writes a modifier as a fixed word (`Shift`, `Alt`…): use `shift` / `alt` / `mod`', () => {
        const fixed = HELP_TOPICS.filter((t) =>
            /`(Shift|Alt|Ctrl|Cmd|Option)\b/.test(topicText(t)),
        );
        expect(fixed.map((t) => t.id)).toEqual([]);
    });

    // lowercase marks (`shift+B`, `alt`) are drawn as ⇧ / ⌥ on a Mac and Shift / Alt elsewhere (keyCaps)
    it.each(['spray', 'copySpray'])('%s names Spray as `shift+B`', (id) => {
        expect(topicText(HELP_TOPICS.find((t) => t.id === id)!)).toMatch(/`shift\+B`/);
    });

    it('copy spray tells how to pick another source with the platform Alt key', () => {
        expect(topicText(HELP_TOPICS.find((t) => t.id === 'copySpray')!)).toMatch(/`alt`\+click/);
    });
});
