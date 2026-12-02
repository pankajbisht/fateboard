// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { FONT_GROUPS } from '@/lib/utils/shapeFonts';
import { fontFamilyConfig } from '@/components/config/fontfamily.config';
import { FONT_FACES } from '../fontFaces.generated';
import { fontFamilyName, isSelfHostedFont } from '../selfHostedFonts';

describe('self-hosted fonts', () => {
    it('reads the family of a CSS font value', () => {
        expect(fontFamilyName("'Open Sans', Arial, sans-serif")).toBe('Open Sans');
        expect(fontFamilyName('Poppins')).toBe('Poppins');
    });

    it('ships every web font a user can pick (run scripts/fonts/gen-font-faces.mjs after a font change)', () => {
        const web = FONT_GROUPS.flatMap((g) => g.fonts).filter((f) => f.google);
        for (const f of web) expect(isSelfHostedFont(f.value), f.label).toBe(true);
        for (const name of [
            'Bubblegum Sans',
            'Comic Neue',
            'Fredoka One',
            'Patrick Hand',
            'Poppins',
        ])
            expect(
                fontFamilyConfig.some((f) => f.value === name) && isSelfHostedFont(name),
                name,
            ).toBe(true);
        expect(isSelfHostedFont('Arial')).toBe(false);
    });

    it('every family has a face (the nearest weight / style is used for the others)', () => {
        for (const [family, faces] of Object.entries(FONT_FACES))
            expect(Object.keys(faces).length, family).toBeGreaterThan(0);
    });
});
