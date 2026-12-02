// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resolveLocale, translate } from '../i18n';
import { JA } from '../ja';

describe('i18n', () => {
    it('System follows the browser; English otherwise', () => {
        expect(resolveLocale('system', ['ja-JP', 'en'])).toBe('ja');
        expect(resolveLocale('system', ['fr-FR', 'en-US'])).toBe('en');
        expect(resolveLocale('system', [])).toBe('en');
        expect(resolveLocale('ja', ['en'])).toBe('ja');
    });

    it('translates by key, falls back to the English in the code, fills placeholders', () => {
        expect(translate('ja', 'rail.shapes', 'Shapes')).toBe('図形');
        expect(translate('ja', 'not.yet', 'Not yet')).toBe('Not yet');
        expect(translate('en', 'rail.shapes', 'Shapes')).toBe('Shapes');
        expect(translate('ja', 'dock.close', 'Close {name}', { name: '書き出し' })).toBe(
            '書き出しを閉じる',
        );
    });

    it('every Japanese entry has text', () => {
        for (const [key, text] of Object.entries(JA)) expect(text.trim(), key).not.toBe('');
    });
});
