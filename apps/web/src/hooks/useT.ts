import { useCallback, useEffect } from 'react';
import { useStore } from '@store';
import { resolveLocale, translate, type Translate } from '@/lib/i18n/i18n';

/**
 * `t(key, english)` in the language of Settings > Language (i18n, 2026-12-01). Also keeps `<html lang>` in step,
 * so screen readers and hyphenation use the right language.
 */
export function useT(): Translate {
    const language = useStore((s) => s.settings.language);
    const locale = resolveLocale(language);
    useEffect(() => {
        if (typeof document !== 'undefined') document.documentElement.lang = locale;
    }, [locale]);
    return useCallback<Translate>(
        (key, english, vars) => translate(locale, key, english, vars),
        [locale],
    );
}
