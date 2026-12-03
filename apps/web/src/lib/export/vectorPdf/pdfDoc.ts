/** A PDF file with drawn pages (lib/export/vectorPdf): content streams, pictures, gradients, transparency groups. */
import { deflate, literal } from '../pdf';

export type Box4 = [number, number, number, number];
/** A picture: JPEG bytes, or RGB rows with an alpha row plane when it is not opaque. */
export type Picture = { width: number; height: number } & (
    { jpeg: Uint8Array } | { rgb: Uint8Array; alpha?: Uint8Array }
);
export type Res = { content: string; names: Map<string, ResourceItem> };
/** What a content stream points at by name: /Im1, /P1 (gradient), /G1 (opacity, blend mode), /X1 (group), /F1 (font). */
export type ResourceItem =
    | { kind: 'XObject'; picture: Picture }
    | { kind: 'XObject'; group: Res; box: Box4 }
    | { kind: 'Pattern' | 'ExtGState' | 'Font'; dict: string };

export interface DrawnPage extends Res {
    pageWidth: number;
    pageHeight: number;
    trimBox?: Box4;
    bleedBox?: Box4;
}

const enc = new TextEncoder();
export const num = (n: number) => {
    const v = Math.round(n * 1e4) / 1e4;
    return Object.is(v, -0) || !Number.isFinite(v) ? '0' : String(v);
};
const corners = (b: Box4) => `[${[b[0], b[1], b[0] + b[2], b[1] + b[3]].map(num).join(' ')}]`;

export async function writeDrawnPdf(
    pages: readonly DrawnPage[],
    title: string,
): Promise<Uint8Array> {
    if (!pages.length) throw new Error('There is no page to put in the PDF.');
    const chunks: Uint8Array[] = [];
    const offsets: number[] = [];
    let size = 0;
    let count = 4; // 1 catalog, 2 pages, 3 info
    const push = (c: Uint8Array | string) => {
        const b = typeof c === 'string' ? enc.encode(c) : c;
        chunks.push(b);
        size += b.length;
    };
    const object = (n: number, dict: string, stream?: Uint8Array) => {
        offsets[n] = size;
        push(`${n} 0 obj\n`);
        if (!stream) return push(`${dict}\nendobj\n`);
        push(`<< ${dict} /Length ${stream.length} >>\nstream\n`);
        push(stream);
        push('\nendstream\nendobj\n');
    };
    const packed = async (dict: string, data: Uint8Array) => {
        const n = count++;
        object(n, `${dict} /Filter /FlateDecode`, await deflate(data));
        return n;
    };

    const image = async (p: Picture): Promise<number> => {
        const head = (space: string) =>
            `/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /${space} /BitsPerComponent 8`;
        if ('jpeg' in p) {
            const n = count++;
            object(n, `${head('DeviceRGB')} /Filter /DCTDecode`, p.jpeg);
            return n;
        }
        const mask = p.alpha ? await packed(head('DeviceGray'), p.alpha) : 0;
        return packed(head('DeviceRGB') + (mask ? ` /SMask ${mask} 0 R` : ''), p.rgb);
    };

    const written = new Map<ResourceItem, number>();
    const resources = async (res: Res): Promise<string> => {
        const byKind = new Map<string, string[]>();
        for (const [name, item] of res.names) {
            let ref = written.get(item);
            if (ref === undefined) {
                if ('picture' in item) ref = await image(item.picture);
                else if ('group' in item) {
                    const inner = await resources(item.group);
                    ref = await packed(
                        `/Type /XObject /Subtype /Form /BBox ${corners(item.box)} /Group << /S /Transparency /CS /DeviceRGB /I true >> /Resources ${inner}`,
                        enc.encode(item.group.content),
                    );
                } else {
                    ref = count++;
                    object(ref, item.dict);
                }
                written.set(item, ref);
            }
            byKind.set(item.kind, [...(byKind.get(item.kind) ?? []), `/${name} ${ref} 0 R`]);
        }
        return `<< ${[...byKind].map(([kind, list]) => `/${kind} << ${list.join(' ')} >>`).join(' ')} >>`;
    };

    push('%PDF-1.4\n%âãÏÓ\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(3, `<< /Title ${literal(title)} /Producer (fateboard) >>`);
    const kids: number[] = [];
    for (const page of pages) {
        const res = await resources(page);
        const content = await packed('', enc.encode(page.content));
        const n = count++;
        kids.push(n);
        const { pageWidth: w, pageHeight: h, trimBox, bleedBox } = page;
        const boxes =
            (trimBox ? ` /TrimBox ${corners(trimBox)}` : '') +
            (bleedBox ? ` /BleedBox ${corners(bleedBox)}` : '');
        object(
            n,
            `<< /Type /Page /Parent 2 0 R /MediaBox ${corners([0, 0, w, h])}${boxes} /Resources ${res} /Contents ${content} 0 R >>`,
        );
    }
    object(
        2,
        `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`,
    );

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
