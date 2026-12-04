/**
 * PDFs from pictures, written by hand (no library): header, a catalog, one page per picture sized in points, a
 * content stream that draws the picture over the whole page, the picture itself (8-bit RGB deflate-compressed
 * with the browser's CompressionStream, or a JPEG as is), an info dictionary and a cross-reference table with
 * exact byte offsets. Print pages carry a TrimBox / BleedBox (2026-12-01, multi-page Export > PDF).
 */
export interface PdfImage {
    width: number;
    height: number;
    /** width × height × 3 bytes, rows top to bottom */
    rgb: Uint8Array;
}

export interface PdfOptions {
    /** page size in points (1/72 inch); default: the picture's pixels at 96 dpi */
    pageWidth?: number;
    pageHeight?: number;
    title?: string;
}

const enc = new TextEncoder();

/** Alpha-over-white: RGBA (what a canvas gives) → RGB. */
export function rgbaOverWhite(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
    const out = new Uint8Array((rgba.length / 4) * 3);
    for (let i = 0, o = 0; i < rgba.length; i += 4, o += 3) {
        const a = rgba[i + 3] / 255;
        out[o] = Math.round(rgba[i] * a + 255 * (1 - a));
        out[o + 1] = Math.round(rgba[i + 1] * a + 255 * (1 - a));
        out[o + 2] = Math.round(rgba[i + 2] * a + 255 * (1 - a));
    }
    return out;
}

export async function deflate(data: Uint8Array): Promise<Uint8Array> {
    if (typeof CompressionStream === 'undefined')
        throw new Error('This browser cannot make a PDF.');
    const source = new ReadableStream<BufferSource>({
        start(controller) {
            controller.enqueue(data as Uint8Array<ArrayBuffer>);
            controller.close();
        },
    });
    const stream = source.pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A PDF string literal: only ASCII is kept, parentheses and backslashes are escaped. */
export const literal = (s: string) =>
    `(${s.replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1')})`;
const num = (n: number) => String(Math.round(n * 100) / 100);

/** One page: its picture and its size in points (1/72 inch); boxes are [x, y, w, h] from the bottom left. */
export interface PdfPage {
    image: PdfImage | { jpeg: Uint8Array; width: number; height: number };
    pageWidth: number;
    pageHeight: number;
    /** the finished page inside the media box (print: the page without its bleed) */
    trimBox?: [number, number, number, number];
    bleedBox?: [number, number, number, number];
}

const box = (b: [number, number, number, number]) =>
    `[${num(b[0])} ${num(b[1])} ${num(b[0] + b[2])} ${num(b[1] + b[3])}]`;

export async function pdfFromImage(image: PdfImage, opts: PdfOptions = {}): Promise<Uint8Array> {
    return pdfFromPages(
        [
            {
                image,
                pageWidth: opts.pageWidth ?? image.width * 0.75,
                pageHeight: opts.pageHeight ?? image.height * 0.75,
            },
        ],
        opts.title ?? 'Scene',
    );
}

/** A PDF with one page per picture, in order. Rejects when a picture does not match its size. */
export async function pdfFromPages(
    pages: readonly PdfPage[],
    title = 'fateboard',
): Promise<Uint8Array> {
    if (pages.length === 0) throw new Error('There is no page to put in the PDF.');
    const chunks: Uint8Array[] = [];
    let size = 0;
    const push = (c: Uint8Array | string) => {
        const b = typeof c === 'string' ? enc.encode(c) : c;
        chunks.push(b);
        size += b.length;
    };
    const offsets: number[] = [];
    const object = (n: number, dict: string, stream?: Uint8Array) => {
        offsets[n] = size;
        push(`${n} 0 obj\n`);
        if (stream) {
            push(`<< ${dict} /Length ${stream.length} >>\nstream\n`);
            push(stream);
            push('\nendstream\nendobj\n');
        } else push(`${dict}\nendobj\n`);
    };

    // objects: 1 catalog, 2 pages, 3 info, then per page: page, content, image
    const first = (i: number) => 4 + i * 3;
    push('%PDF-1.4\n%âãÏÓ\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = pages.map((_, i) => `${first(i)} 0 R`).join(' ');
    object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
    object(3, `<< /Title ${literal(title)} /Producer (fateboard) >>`);

    for (const [i, page] of pages.entries()) {
        const n = first(i);
        const { pageWidth: pw, pageHeight: ph, image } = page;
        let pixels: Uint8Array;
        let filter: string;
        if ('jpeg' in image) {
            pixels = image.jpeg;
            filter = '/DCTDecode';
        } else {
            if (
                !(image.width > 0 && image.height > 0) ||
                image.rgb.length !== image.width * image.height * 3
            )
                throw new Error('The picture does not match its size.');
            pixels = await deflate(image.rgb);
            filter = '/FlateDecode';
        }
        const boxes =
            (page.trimBox ? ` /TrimBox ${box(page.trimBox)}` : '') +
            (page.bleedBox ? ` /BleedBox ${box(page.bleedBox)}` : '');
        object(
            n,
            `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pw)} ${num(ph)}]${boxes} /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`,
        );
        object(n + 1, '', enc.encode(`q ${num(pw)} 0 0 ${num(ph)} 0 0 cm /Im0 Do Q`));
        object(
            n + 2,
            `/Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ${filter}`,
            pixels,
        );
    }

    const count = first(pages.length);
    const xref = size;
    push(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
    push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    const out = new Uint8Array(size);
    let p = 0;
    for (const c of chunks) {
        out.set(c, p);
        p += c.length;
    }
    return out;
}
