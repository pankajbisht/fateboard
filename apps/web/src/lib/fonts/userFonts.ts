/** Font files the user adds: reading a file, and giving it to the browser under a family name. */
export interface UserFont {
    id: string;
    /** The family name text stores. */
    name: string;
    /** The file as a `data:` URL. */
    data: string;
}

export const FONT_FILES = '.ttf,.otf,.woff,.woff2';
export const MAX_FONT_BYTES = 10 * 1024 * 1024;

export const isUserFont = (v: unknown): v is UserFont => {
    const f = v as Partial<UserFont> | null;
    return (
        !!f &&
        typeof f.id === 'string' &&
        typeof f.name === 'string' &&
        typeof f.data === 'string' &&
        f.data.startsWith('data:')
    );
};

/** "Brand_Sans-Bold.woff2" → "Brand Sans Bold": no quotes or commas, which would break the CSS font list. */
export const fontNameOf = (fileName: string) =>
    fileName
        .replace(/\.[^.]+$/, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
        .slice(0, 60) || 'My font';

/** A name not taken by another family. */
export function freeFontName(name: string, taken: readonly string[]): string {
    const used = new Set(taken.map((t) => t.toLowerCase()));
    let free = name;
    for (let n = 2; used.has(free.toLowerCase()); n++) free = `${name} ${n}`;
    return free;
}

const bytesOf = (dataUrl: string): ArrayBuffer => {
    const raw = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer;
};

/**
 * Registers the font (from its bytes: no request, so the page's CSP has nothing to allow). Rejects when the file is not a
 * font the browser can read.
 */
export async function registerUserFont(font: UserFont): Promise<FontFace> {
    const face = new FontFace(font.name, bytesOf(font.data));
    await face.load();
    document.fonts.add(face);
    return face;
}
