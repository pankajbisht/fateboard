import { FONT_FACES } from './fontFaces.generated';

/**
 * Self-hosted web fonts (@fontsource, bundled by Vite): no request to Google Fonts, so text looks the same
 * offline, in the installed PWA and in the desktop app. A face's `@font-face` rules are added on first use
 * (one small CSS chunk); the browser downloads only the font files (unicode ranges) the text needs.
 */
const registered = new Map<string, Promise<boolean>>();

/** `"'Open Sans', Arial, sans-serif"` → `Open Sans` */
export const fontFamilyName = (value: string) =>
    (value.split(',')[0] ?? '').replace(/['"]/g, '').trim();

const facesOf = (family: string) => FONT_FACES[fontFamilyName(family).toLowerCase()];

/** Whether fateboard ships this family (otherwise it is a system font or unknown). */
export const isSelfHostedFont = (family: string) => facesOf(family) !== undefined;

/** The shipped face nearest to `weight`, in the asked style when the family has it. */
function nearestFace(
    faces: Record<string, unknown>,
    weight: number,
    italic: boolean,
): string | null {
    const keys = Object.keys(faces);
    const sameStyle = keys.filter((k) => k.endsWith('-italic') === italic);
    let best: string | null = null;
    let distance = Infinity;
    for (const key of sameStyle.length > 0 ? sameStyle : keys) {
        const d = Math.abs(parseInt(key, 10) - weight);
        if (d < distance) {
            distance = d;
            best = key;
        }
    }
    return best;
}

/** Adds the `@font-face` rules of one face. Resolves to false for system / unknown fonts; never rejects. */
export function registerFontFace(family: string, weight = 400, italic = false): Promise<boolean> {
    const faces = facesOf(family);
    const key = faces ? nearestFace(faces, weight, italic) : null;
    if (!faces || !key) return Promise.resolve(false);
    const id = `${fontFamilyName(family).toLowerCase()}/${key}`;
    let pending = registered.get(id);
    if (!pending) {
        pending = faces[key]!().then(
            () => true,
            (error: unknown) => {
                // a failed chunk load may retry later: offline before the first visit, or Safari cancelling
                // the font stylesheets of a page that is being left (WebKit fires `error` for those). Not an
                // app error: text keeps its fallback font.
                registered.delete(id);
                console.warn(`[fonts] could not load ${id}:`, error);
                return false;
            },
        );
        registered.set(id, pending);
    }
    return pending;
}

/**
 * Registers and downloads a face, so Fabric measures text with it (not with a fallback font). Safe for
 * system fonts; never rejects.
 */
export async function loadFontFace(family: string, weight = 400, italic = false): Promise<void> {
    const name = fontFamilyName(family);
    if (!name || typeof document === 'undefined') return;
    await registerFontFace(name, weight, italic);
    if (!document.fonts) return;
    try {
        await document.fonts.load(`${italic ? 'italic ' : ''}${weight} 32px "${name}"`, 'Aa');
    } catch {
        /* blocked or offline before the first visit: the fallback font keeps working */
    }
}
