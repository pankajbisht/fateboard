// @vitest-environment node
/// <reference types="node" />
/**
 * Google Analytics was removed (owner, 2026-12-03): there was no privacy page or consent, and the
 * site's own CSP blocked its hits (BUG-290). Errors stay in the local log (Settings > App and
 * storage). Remote analytics must not come back without a privacy page and consent.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const SOURCES = import.meta.glob<string>(
    ['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/test/**', '!/src/**/*.test.{ts,tsx}'],
    { query: '?raw', import: 'default', eager: true },
);
const TRACKERS = /gtag|googletagmanager|google-analytics|analytics\.google|VITE_GA_ID/;

const root = (file: string) => readFileSync(`${process.cwd()}/${file}`, 'utf8');

describe('no remote analytics', () => {
    it('no source file loads or configures Google Analytics', () => {
        const hits = Object.entries(SOURCES).flatMap(([file, text]) =>
            text
                .split('\n')
                .map((line, i) => ({ line, at: `${file}:${i + 1}` }))
                .filter(({ line }) => TRACKERS.test(line))
                .map(({ at }) => at),
        );
        expect(hits).toEqual([]);
    });

    it('index.html, the build config and the env example have no analytics id', () => {
        for (const file of ['index.html', 'vite.config.ts', '.env.example', 'Dockerfile']) {
            expect(root(file), file).not.toMatch(TRACKERS);
        }
    });
});
