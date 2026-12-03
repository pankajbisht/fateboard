/** Sizes for opened PDFs (pure). PDF points are 72 per inch, page px 96. */
import { MAX_IMAGE_SIDE } from '../downscaleImage';

export const MAX_PDF_PAGES = 50;
const PX_PER_POINT = 96 / 72;
/** Twice the page's own px: sharp when zoomed in or printed small. */
const DETAIL = 2;
const MAX_SIDE = 10000;

/** The page in px, and the scale to draw it at (pdf.js scale 1 = points). */
export function pdfPageSize(widthPt: number, heightPt: number) {
    const fit = Math.min(1, MAX_SIDE / (Math.max(widthPt, heightPt, 1) * PX_PER_POINT));
    const width = Math.max(1, Math.round(widthPt * PX_PER_POINT * fit));
    const height = Math.max(1, Math.round(heightPt * PX_PER_POINT * fit));
    const side = Math.max(widthPt, heightPt, 1);
    return { width, height, scale: Math.min(PX_PER_POINT * fit * DETAIL, MAX_IMAGE_SIDE / side) };
}

/** What to say afterwards. */
export function pdfDone(name: string, opened: number, total: number): string {
    const pages = `${opened} ${opened === 1 ? 'page' : 'pages'}`;
    return opened < total
        ? `Opened the first ${pages} of ${name}: it has ${total}.`
        : `Opened ${name} (${pages}).`;
}
