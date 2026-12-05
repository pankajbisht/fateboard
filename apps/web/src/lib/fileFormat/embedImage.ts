/**
 * Images that travel with the board (BUG-159, owner 2026-12-05): a picture placed from a site address (a template
 * photo) is saved as that address, so the page loses it offline, on another host or once the file is renamed.
 * Placing it as a `data:` URL keeps it in the project, like an imported photo.
 */

/** Reads a file as a `data:` URL, so the image keeps a source that works after a reload. */
export function readAsDataURL(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
        reader.readAsDataURL(file);
    });
}

/**
 * The image at `src` as a `data:` URL; `src` itself when it already is one or cannot be read (the image then
 * loads from the address, as before). Only images: anything else keeps its address.
 */
export async function embedImageSource(src: string): Promise<string> {
    if (/^data:/i.test(src)) return src;
    try {
        const res = await fetch(src);
        if (!res.ok) return src;
        const blob = await res.blob();
        return blob.type.startsWith('image/') ? await readAsDataURL(blob) : src;
    } catch (err) {
        console.warn('[image] could not embed, keeping the address:', src, err);
        return src;
    }
}
