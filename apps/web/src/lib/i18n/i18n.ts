import { JA } from './ja';

/**
 * Translations (i18n, 2026-12-01): `t(key, english)` keeps the English text in the code (the source and the
 * fallback), and other languages are dictionaries by key. Strings move to keys a screen at a time; anything not
 * translated yet shows in English. In-house, no dependency. Language: Settings > Language (System follows the
 * browser).
 */
export const LANGUAGES = ['system', 'en', 'ja'] as const;
export type Language = (typeof LANGUAGES)[number];
export type Locale = Exclude<Language, 'system'>;

export const LANGUAGE_LABELS: Record<Language, string> = {
    system: 'System',
    en: 'English',
    ja: '日本語',
};

const DICTIONARIES: Record<Locale, Readonly<Record<string, string>>> = { en: {}, ja: JA };

/** The locale a setting means (System: the browser's first language, when we have it). */
export function resolveLocale(
    language: Language,
    preferred = globalThis.navigator?.languages ?? [],
): Locale {
    if (language !== 'system') return language;
    for (const tag of preferred) {
        const base = tag.toLowerCase().split('-')[0];
        if (base === 'ja') return 'ja';
        if (base === 'en') return 'en';
    }
    return 'en';
}

/** `{name}` placeholders filled from `vars`. */
const fill = (text: string, vars?: Record<string, string | number>) =>
    vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;

/** The text for `key` in `locale`, else the English text given in the code. */
export const translate = (
    locale: Locale,
    key: string,
    english: string,
    vars?: Record<string, string | number>,
) => fill(DICTIONARIES[locale][key] ?? english, vars);

export type Translate = (
    key: string,
    english: string,
    vars?: Record<string, string | number>,
) => string;
