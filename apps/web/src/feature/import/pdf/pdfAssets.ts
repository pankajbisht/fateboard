/**
 * Fonts, character maps and decoders pdf.js asks for by name. They are files of our own site (the security policy allows
 * no other), fetched only when a PDF needs one.
 */
const FILES = import.meta.glob<string>(
    [
        '/node_modules/pdfjs-dist/cmaps/*.bcmap',
        '/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}',
        '/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm',
    ],
    { query: '?url&no-inline', import: 'default', eager: true },
);
const byName = new Map(Object.entries(FILES).map(([path, url]) => [path.split('/').pop()!, url]));

/** pdf.js makes one per document and calls `fetch` with the plain file name. */
export class PdfFiles {
    async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
        const url = byName.get(filename);
        const answer = url ? await fetch(url) : null;
        if (!answer?.ok) throw new Error(`[import] pdf.js file not found: ${filename}`);
        return new Uint8Array(await answer.arrayBuffer());
    }
}
