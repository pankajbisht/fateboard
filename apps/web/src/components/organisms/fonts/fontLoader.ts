import { registerFontFace } from '@/lib/fonts/selfHostedFonts';

// ============================================================
// Font loader
// Fabric measures text with the browser's current fonts, so a font MUST be loaded before a
// Textbox is created with it (otherwise width/height are measured with a fallback font).
// ============================================================

export type FontRequest = {
    fontFamily: string;
    fontWeight: number;
    italic?: boolean;
};

const SYSTEM_FONTS = new Set([
    'arial',
    'helvetica',
    'times new roman',
    'georgia',
    'verdana',
    'courier new',
    'tahoma',
    'trebuchet ms',
    'impact',
    'sans-serif',
    'serif',
    'monospace',
    'system-ui',
]);

/**
 * Loads every font a template uses. Safe to call many times (cached) and safe to call for
 * system fonts. Never rejects.
 */
export async function loadTemplateFonts(fonts: FontRequest[]): Promise<void> {
    if (typeof document === 'undefined' || fonts.length === 0) return;

    const byFamily = new Map<string, FontRequest[]>();
    for (const font of fonts) {
        if (!font.fontFamily || SYSTEM_FONTS.has(font.fontFamily.toLowerCase())) continue;
        const list = byFamily.get(font.fontFamily) ?? [];
        list.push(font);
        byFamily.set(font.fontFamily, list);
    }

    // self-hosted faces (lib/fonts): declare each one, nearest shipped weight
    await Promise.all(
        [...byFamily.values()].flatMap((requests) =>
            requests.map((r) => registerFontFace(r.fontFamily, r.fontWeight, r.italic)),
        ),
    );

    // The @font-face rules only DECLARE the fonts; this downloads the actual font files.
    await Promise.all(
        fonts.map((font) =>
            document.fonts
                .load(
                    `${font.italic ? 'italic ' : ''}${font.fontWeight} 32px "${font.fontFamily}"`,
                    'Aa',
                )
                .catch(() => []),
        ),
    );
}
