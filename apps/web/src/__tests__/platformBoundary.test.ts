// @vitest-environment node
/**
 * The platform port (docs/DESKTOP.md §3, PLATFORMS.md §3.1): web code never imports Electron or Tauri, and only
 * `src/platform/**` talks to the desktop shell (`window.fateboard`). The shell can then change (Electron → Tauri)
 * without touching the editor.
 */
import { describe, expect, it } from 'vitest';

const SRC = import.meta.glob<string>(
    ['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/**/__tests__/**', '!/src/test/**'],
    { query: '?raw', import: 'default', eager: true },
);

const code = (text: string) =>
    text
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join('\n');

const offenders = (pattern: RegExp, allow = (_: string) => false) =>
    Object.entries(SRC)
        .filter(([file, text]) => !allow(file) && pattern.test(code(text)))
        .map(([file]) => file);

describe('platform boundary', () => {
    it('no web file imports Electron or Tauri', () => {
        expect(offenders(/from\s+['"](electron|@tauri-apps\/[^'"]+)['"]/)).toEqual([]);
    });

    it('only src/platform reads the desktop bridge (window.fateboard)', () => {
        expect(
            offenders(/window\s*\.\s*fateboard\b|globalThis[^;\n]*\bfateboard\b/, (f) =>
                f.startsWith('/src/platform/'),
            ),
        ).toEqual([]);
    });
});
