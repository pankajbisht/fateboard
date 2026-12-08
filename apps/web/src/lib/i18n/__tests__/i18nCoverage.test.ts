/**
 * Japanese is partial (owner, 2026-12-03: "mark partial for now"): only some screens are translated
 * (docs/CONVENTIONS.md "Translations"). What is translated must stay translated: every key the code
 * asks for has Japanese, a new left-rail item, dock tab or Settings section gets Japanese with it,
 * and no Japanese entry is left behind when its string goes away.
 */
import { describe, expect, it } from 'vitest';
import editorsidebarconfig from '@/components/organisms/editorsidebar/editorsidebar.config';
import { TABS_CONFIG } from '@/components/config/tabs.config';
import { LAYER_BLENDS } from '@/lib/canvas/docLayers';
import { HARMONIES } from '@/lib/colorHarmony';
import { GRADIENT_PRESETS, SHADOW_PRESETS } from '@/lib/fillStyle';
import { JA } from '../ja';

const SOURCES = import.meta.glob<string>(
    ['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/test/**', '!/src/**/*.test.{ts,tsx}'],
    { query: '?raw', import: 'default', eager: true },
);
const SETTINGS_PAGE = '/src/components/pages/Setting/EditorSettingPage.tsx';

/** Keys of `t('key', 'English')` calls with a literal key. */
const literalKeys = new Set(
    Object.values(SOURCES).flatMap((text) =>
        [...text.matchAll(/\bt\(\s*'([a-z][\w-]*(?:\.[\w-]+)+)'\s*,/g)].map((m) => m[1]!),
    ),
);

/** Keys built from ids: t(`rail.${item.id}`), t(`dock.tab.${tab.id}`), t(`settings.section.${id}`). */
const settingsSections = [
    ...SOURCES[SETTINGS_PAGE]!.split('const SECTIONS')[1]!.matchAll(/^\s{8}id: '([\w-]+)'/gm),
].map((m) => m[1]!);
/** Keys of a list written in one file: `['multiply', …]` or `{ key: 'align-left', …}`. */
const listed = (file: string, name: string, entry: RegExp) =>
    [...SOURCES[file]!.split(`const ${name}`)[1]!.split('\n];')[0]!.matchAll(entry)].map(
        (m) => m[1]!,
    );
const LAYER_MENU = '/src/components/organisms/layer/layerMenu.ts';
const panelBlends = listed(LAYER_MENU, 'BLEND_MODES', /\['([\w-]+)',/g);
const aligns = listed(LAYER_MENU, 'ALIGN_TOOLS', /key: '([\w-]+)'/g);

const idKeys = new Set([
    ...[...LAYER_BLENDS, ...panelBlends].map((id) => `layers.blend.${id}`),
    ...aligns.map((id) => `layers.align.${id}`),
    ...HARMONIES.flatMap((h) => [`appearance.harmony.${h.id}`, `appearance.harmonyHint.${h.id}`]),
    'appearance.harmony.custom',
    ...SHADOW_PRESETS.map((p) => `appearance.shadowPreset.${p.id}`),
    ...GRADIENT_PRESETS.map((p) => `appearance.gradientPreset.${p.id}`),
    ...editorsidebarconfig.map((item) => `rail.${item.id}`),
    ...TABS_CONFIG.map((tab) => `dock.tab.${tab.id}`),
    ...settingsSections.map((id) => `settings.section.${id}`),
]);

describe('Japanese coverage (partial, guarded)', () => {
    it('reads the Settings sections it guards', () => {
        expect(settingsSections.length).toBeGreaterThan(1);
    });

    it('every literal key the code translates has Japanese', () => {
        expect([...literalKeys].filter((key) => !JA[key])).toEqual([]);
    });

    it('every key built from an id (rail, dock tab, Settings section, list entry) has Japanese', () => {
        expect([...idKeys].filter((key) => !JA[key])).toEqual([]);
    });

    it('every Japanese entry is still used by the code', () => {
        const unused = Object.keys(JA).filter((key) => !literalKeys.has(key) && !idKeys.has(key));
        expect(unused).toEqual([]);
    });
});
