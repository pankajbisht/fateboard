import { util, type FabricObject } from 'fabric';
import { serializeCanvas } from '@/lib/serialization';

/**
 * Startup race (BUG-187): the saved project is read asynchronously, and the user can draw before the read
 * ends. Those objects are captured as JSON, the saved project is opened, and then they are put back on top,
 * so neither the saved project nor the new drawing is lost.
 */
type EarlyCanvas = Parameters<typeof serializeCanvas>[0] & {
    add: (...objects: FabricObject[]) => unknown;
    requestRenderAll: () => void;
};

/** The objects on the canvas now (helpers excluded: they are never exported), as JSON. */
export const captureEarlyEdits = (canvas: EarlyCanvas, props: readonly string[]): object[] =>
    (serializeCanvas(canvas, props).objects as object[] | undefined) ?? [];

/** Adds `early` back on top of the opened project. Resolves to whether anything was added. */
export async function restoreEarlyEdits(canvas: EarlyCanvas, early: object[]): Promise<boolean> {
    if (early.length === 0) return false;
    try {
        const objects = await util.enlivenObjects<FabricObject>(early);
        canvas.add(...objects);
        canvas.requestRenderAll();
        return true;
    } catch (error) {
        console.error('[canvas] the drawing made during startup could not be kept:', error);
        return false;
    }
}
