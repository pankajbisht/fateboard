/** Opens a PDF: every page becomes a board page of the same size with a picture to draw on. pdf.js loads on first use. */
import { useStore } from '@/store';
import {
    addImportedPage,
    breathe,
    ImportProblem,
    pictureJson,
    shortName,
    withImport,
} from '../importedPage';
import { MAX_PDF_PAGES, pdfDone, pdfPageSize } from './pdfPages';

export const importPDF = (file: File) =>
    withImport('PDF', file, async () => {
        const [pdfjs, { default: worker }, { PdfFiles }] = await Promise.all([
            import('pdfjs-dist'),
            import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
            import('./pdfAssets'),
        ]);
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const task = pdfjs.getDocument({
            data: new Uint8Array(await file.arrayBuffer()),
            BinaryDataFactory: PdfFiles,
            useWorkerFetch: false,
            // asked for by name through PdfFiles; pdf.js only checks that they are there
            ...{ cMapUrl: '/', standardFontDataUrl: '/', wasmUrl: '/' },
            enableXfa: false,
        });
        try {
            const doc = await task.promise.catch((err: unknown) => {
                if ((err as { name?: string } | null)?.name === 'PasswordException')
                    throw new ImportProblem('This PDF is protected with a password.');
                throw err;
            });
            const count = Math.min(doc.numPages, MAX_PDF_PAGES);
            const name = file.name.replace(/\.pdf$/i, '');
            let first: string | null = null;
            for (let n = 1; n <= count; n++) {
                const page = await doc.getPage(n);
                const points = page.getViewport({ scale: 1 });
                const { width, height, scale } = pdfPageSize(points.width, points.height);
                const viewport = page.getViewport({ scale });
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(viewport.width));
                canvas.height = Math.max(1, Math.round(viewport.height));
                await page.render({ canvas, viewport, background: '#ffffff' }).promise;
                const place = { left: 0, top: 0, w: width, h: height };
                const id = await addImportedPage({
                    name: count === 1 ? name : `${name.slice(0, 70)} ${n}`,
                    ...{ width, height },
                    objects: [pictureJson(canvas, 'image/jpeg', place, { name: `PDF page ${n}` })],
                });
                canvas.width = 0; // release the pixels now, not at GC
                page.cleanup();
                if (!id) throw new Error('The page could not be added.');
                first ??= id;
                await breathe();
            }
            if (first && count > 1) await useStore.getState().switchPage(first);
            return pdfDone(shortName(file.name), count, doc.numPages);
        } finally {
            void task.destroy();
        }
    });
