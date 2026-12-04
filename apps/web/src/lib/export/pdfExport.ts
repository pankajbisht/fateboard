/** Collects the pages of one PDF, each while it is open on the board: as pictures, or drawn (lib/export/vectorPdf). */
import type * as fabric from 'fabric';
import { pdfFromPages, type PdfPage } from './pdf';
import { printCurrentPage, type PrintOptions } from './printPage';
import { createGlyphs } from './vectorPdf/glyphs';
import { writeDrawnPdf, type DrawnPage } from './vectorPdf/pdfDoc';
import { vectorCurrentPage } from './vectorPdf/vectorPage';

export function createPdfExport(vector: boolean) {
    const pictures: PdfPage[] = [];
    const drawn: DrawnPage[] = [];
    const glyphs = vector ? createGlyphs() : null; // every letter is traced once per file
    return {
        add: async (canvas: fabric.Canvas, o: PrintOptions, underlay: fabric.FabricObject[]) => {
            if (glyphs) drawn.push(await vectorCurrentPage(canvas, { ...o, glyphs, underlay }));
            else pictures.push(await printCurrentPage(canvas, o));
        },
        finish: (title: string) =>
            vector ? writeDrawnPdf(drawn, title) : pdfFromPages(pictures, title),
    };
}
