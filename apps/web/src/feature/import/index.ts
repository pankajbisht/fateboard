import { importImage } from './imageImporter';
import { timedAsync } from '@/lib/perf/perfMarks';
import { importSVG } from './svgImporter';
import * as fabric from 'fabric';
import { importFabricJSON } from './importFabricJSON';
import { useStore } from '@/store';
import { unpackProject } from '@/lib/fileFormat/fateboardFile';
import { dropRemoteRefs } from '@/lib/fileFormat/localSources';
import { reportLeftOut } from './leftOut';

// export async function importFile(
//   canvas: fabric.Canvas,
//   file: File
// ) {
//   const ext = file.name.split('.').pop()?.toLowerCase();

//   if (!ext) return;

//   if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
//     return importImage(canvas, file);
//   }

//   if (ext === 'svg' || ext === 'fateboard') {
//     return importSVG(canvas, file);
//   }

//   if (ext === 'app') {
//     return importAppFile(canvas, file);
//   }

//   alert('Unsupported file type');
// }

function getFileType(file: File) {
    const ext = file.name.split('.').pop()?.toLowerCase();

    if (ext === 'svg') return 'svg';
    if (ext === 'fateboard' || ext === 'json') return 'fabric-json';
    if (ext === 'pdf' || ext === 'psd') return ext;

    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext!)) {
        return 'image';
    }

    return 'unknown';
}

/** A saved project (all pages): `{ app: 'fateboard', pages: [...] }` or a bare page list. */
export function isProjectJSON(data: unknown): boolean {
    if (Array.isArray(data)) return data.length > 0;
    const d = data as { app?: unknown; pages?: unknown } | null;
    return !!d && typeof d === 'object' && Array.isArray(d.pages);
}

/** Project file -> all pages (pages slice); anything else -> the older single-board import. */
async function importBoardOrProject(canvas: fabric.Canvas, file: File) {
    let data: unknown = null;
    let text = '';
    try {
        // a .fateboard zip (file format v1, Q17) or plain JSON (older files)
        text = await unpackProject(new Uint8Array(await file.arrayBuffer()));
        data = JSON.parse(text);
    } catch {
        /* not JSON: the board importer reports it */
    }
    if (isProjectJSON(data)) {
        // only images that travel with the file or come from this site (BUG-160)
        const local = dropRemoteRefs(data);
        if (local.dropped) text = JSON.stringify(local.value);
        const ok = await useStore.getState().importProject?.(text);
        if (!ok)
            void useStore.getState().alertDialog({
                title: "Can't open project",
                message: `"${file.name}" is not a valid Fateboard project.`,
            });
        else reportLeftOut(file.name, local.dropped);
        return;
    }
    return importFabricJSON(canvas, file);
}

/** `at`: where a picture's centre goes (a drop); projects ignore it. */
export async function importFile(canvas: fabric.Canvas, file: File, at?: { x: number; y: number }) {
    const type = getFileType(file);

    switch (type) {
        case 'image':
            return timedAsync('import:image', () => importImage(canvas, file, at));

        case 'svg':
            return importSVG(canvas, file, at);

        case 'fabric-json':
            return importBoardOrProject(canvas, file);

        // each with its reader, loaded on first use
        case 'pdf':
            return (await import('./pdf/pdfImporter')).importPDF(file);

        case 'psd':
            return (await import('./psd/psdImporter')).importPSD(file);

        default:
            void useStore.getState().alertDialog({
                title: 'Unsupported file type',
                message: `"${file.name}" can't be opened. Use PNG, JPG, WEBP, SVG, PDF, PSD, .fateboard or .json.`,
            });
    }
}
