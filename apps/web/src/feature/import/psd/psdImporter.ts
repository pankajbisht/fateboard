/** Opens a Photoshop file as a page: a board layer per layer, with a picture on it. ag-psd loads on first use. */
import {
    addImportedPage,
    breathe,
    cappedSheet,
    ImportProblem,
    pictureJson,
    shortName,
    withImport,
    type ObjectJson,
} from '../importedPage';
import { applyMask, planPsd, psdProblem, sizeOf, type PsdHead, type PsdLayer } from './psdPlan';

type Pixels = { data: ArrayLike<number>; width: number; height: number };

/** The pixels on a canvas of their own size. */
function sheetOf(pixels: Pixels): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas to draw on.');
    const image = new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height);
    ctx.putImageData(image, 0, 0);
    return canvas;
}

export const importPSD = (file: File) =>
    withImport('PSD', file, async () => {
        const psdLib = await import('ag-psd');
        // the structure only: no pixels are decoded before the sizes are known
        const psd = psdLib.readPsd(await file.arrayBuffer(), {
            useRawData: true,
            useRawThumbnail: true,
            skipLinkedFilesData: true,
            imageResourcesWhitelist: [],
        });
        const problem = psdProblem(psd as PsdHead);
        if (problem) throw new ImportProblem(problem);

        const plan = planPsd(psd as PsdHead);
        const objects: ObjectJson[] = [];
        for (const { layer, layerId, name } of plan.pictures) {
            const own = layer as PsdLayer & Parameters<typeof psdLib.getLayerImageData>[0];
            const pixels = psdLib.getLayerImageData(own);
            if (!pixels) continue;
            const { left = 0, top = 0, mask } = layer;
            const data = new Uint8ClampedArray(pixels.data);
            const shape = mask && !mask.disabled ? sizeOf(mask) : null;
            const gray = shape && shape.w > 0 && shape.h > 0 && psdLib.getLayerMaskImageData(own);
            if (shape)
                applyMask(
                    { data, width: pixels.width, height: pixels.height, left, top },
                    gray
                        ? {
                              // an ImageData's fields are getters: `...gray` would copy nothing
                              data: gray.data,
                              ...{ width: gray.width, height: gray.height },
                              ...{ left: mask!.left ?? 0, top: mask!.top ?? 0 },
                          }
                        : { data: [], width: 0, height: 0, left: 0, top: 0 },
                    mask!.defaultColor ?? 255,
                );
            const full = sheetOf({ data, width: pixels.width, height: pixels.height });
            const { canvas, ctx } = cappedSheet(pixels.width, pixels.height);
            ctx.drawImage(full, 0, 0, canvas.width, canvas.height);
            objects.push(
                pictureJson(
                    canvas,
                    'image/png',
                    { left, top, w: pixels.width, h: pixels.height },
                    { layerId, name },
                ),
            );
            await breathe(); // the pixels of one layer at a time
        }

        // a flat file has no layers, only the finished picture
        if (!objects.length) {
            const flat = psdLib.getCompositeImageData(psd);
            if (!flat) throw new ImportProblem('There is no picture in this file.');
            const { canvas, ctx } = cappedSheet(flat.width, flat.height);
            ctx.drawImage(sheetOf(flat), 0, 0, canvas.width, canvas.height);
            const place = { left: 0, top: 0, w: psd.width, h: psd.height };
            objects.push(pictureJson(canvas, 'image/png', place, { name: 'Background' }));
            plan.docLayers.length = 0;
        }
        const id = await addImportedPage({
            name: file.name.replace(/\.psd$/i, ''),
            ...{ width: psd.width, height: psd.height, objects },
            ...(plan.docLayers.length ? { docLayers: plan.docLayers } : {}),
        });
        if (!id) throw new Error('The page could not be added.');
        const lost = plan.lost.length ? ` Not kept: ${plan.lost.join(', ')}.` : '';
        return `Opened ${shortName(file.name)} (${objects.length} ${objects.length === 1 ? 'layer' : 'layers'}).${lost}`;
    });
