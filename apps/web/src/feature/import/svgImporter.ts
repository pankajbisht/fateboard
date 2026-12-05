import * as fabric from 'fabric';
import { useStore } from '@/store';
import { creationScaleOf } from '@/lib/canvas/creationScale';
import { dropRemoteSvgRefs } from '@/lib/fileFormat/localSources';
import { IMAGE_BASE_SIZE } from './imageImporter';
import { reportLeftOut } from './leftOut';

/** A file that adds nothing must say so (BUG-158): before, the only trace was in the console. */
const reportUnreadable = (file: File) => {
    void useStore.getState().alertDialog({
        title: "Can't open SVG",
        message: `"${file.name}" has no shapes Fateboard can read.`,
    });
};

/** `at`: the drawing's centre (a drop); else the middle of the view. */
export async function importSVG(canvas: fabric.Canvas, file: File, at?: { x: number; y: number }) {
    if (!canvas || !file) return;

    try {
        // only images that travel with the file or come from this site (BUG-160)
        const { text: svgText, dropped } = dropRemoteSvgRefs(await file.text());
        // the shape of the result changed between Fabric versions: array, object, or { objects }
        const result: unknown = await fabric.loadSVGFromString(svgText);

        let objects: fabric.Object[] = [];

        // ✅ Case 1: Array
        if (Array.isArray(result)) {
            objects = result as fabric.Object[];
        }

        // ✅ Case 2: Single Fabric object
        else if ((result as fabric.Object | null)?.type) {
            objects = [result as fabric.Object];
        }

        // ✅ Case 3: { objects, options }
        else if ((result as { objects?: fabric.Object[] } | null)?.objects) {
            objects = (result as { objects: fabric.Object[] }).objects;
        }

        // Fabric leaves a hole for every element it cannot build
        objects = objects.filter(Boolean);

        if (!objects.length) {
            // only remote images in it: say why it is empty
            reportLeftOut(file.name, dropped);
            reportUnreadable(file);
            return;
        }

        // ✅ Create final Fabric object
        const svgObject = objects.length === 1 ? objects[0] : new fabric.Group(objects);

        // the middle of what is shown (page centre on a design page, view centre on a whiteboard)
        const center = at ?? canvas.getVpCenter();

        svgObject.set({
            left: center.x,
            top: center.y,
            originX: 'center',
            originY: 'center',
            selectable: true,
            evented: true,
        });

        // vector art: longer side fitted to the base size for this page / zoom (lib/canvas/creationScale)
        const longer = Math.max(svgObject.width || 0, svgObject.height || 0);
        if (longer > 0) {
            svgObject.scale((IMAGE_BASE_SIZE * creationScaleOf(useStore.getState())) / longer);
        }

        svgObject.setCoords();

        canvas.add(svgObject);
        canvas.setActiveObject(svgObject);
        canvas.requestRenderAll();
        reportLeftOut(file.name, dropped);
    } catch (err) {
        console.error('[import] SVG import failed', err);
        reportUnreadable(file);
    }
}
