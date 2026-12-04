/**
 * Crop handles on a picture: drag an edge or a corner to show less or more of it, drag the picture to move it inside the
 * crop; the hidden rest shows faintly. (Fabric's own cropping extension needs a package that is not installed.)
 */
import { Control, Point, controlsUtils, util, type FabricImage, type ObjectEvents } from 'fabric';
import { cropOf, fullCrop, setCrop, type CropRect } from './imageCrop';

/** Smallest part of a picture that can be shown, in its own pixels. */
const MIN = 4;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** One axis: the edge on `side` (-1 start, 1 end) goes to `at`; the other edge stays. */
const dragEdge = (start: number, size: number, max: number, side: number, at: number) => {
    const end = start + size;
    const min = Math.min(MIN, max);
    if (side > 0) return [start, clamp(at, start + min, max) - start];
    if (side < 0) {
        const next = clamp(at, 0, end - min);
        return [next, end - next];
    }
    return [start, size];
};

/** The crop after a handle moved to a page point; flips turn "right on the page" into "left in the picture". */
export function cropByHandle(img: FabricImage, sideX: number, sideY: number, at: Point): CropRect {
    const full = fullCrop(img);
    const now = cropOf(img);
    const local = at.transform(util.invertTransform(img.calcTransformMatrix()));
    const [cropX, width] = dragEdge(
        now.cropX,
        now.width,
        full.width,
        img.flipX ? -sideX : sideX,
        now.cropX + now.width / 2 + local.x,
    );
    const [cropY, height] = dragEdge(
        now.cropY,
        now.height,
        full.height,
        img.flipY ? -sideY : sideY,
        now.cropY + now.height / 2 + local.y,
    );
    return { cropX: cropX!, cropY: cropY!, width: width!, height: height! };
}

const handle = (sideX: number, sideY: number) =>
    new Control({
        x: sideX / 2,
        y: sideY / 2,
        actionName: 'crop',
        cursorStyleHandler: controlsUtils.scaleCursorStyleHandler,
        actionHandler: (_e, { target }, x, y) => {
            setCrop(
                target as FabricImage,
                cropByHandle(target as FabricImage, sideX, sideY, new Point(x, y)),
            );
            return true;
        },
    });

const cropControls = () => ({
    tl: handle(-1, -1),
    mt: handle(0, -1),
    tr: handle(1, -1),
    ml: handle(-1, 0),
    mr: handle(1, 0),
    bl: handle(-1, 1),
    mb: handle(0, 1),
    br: handle(1, 1),
});

/** Dragging the picture moves it under the crop, which stays where it is on the page. */
function panInside(img: FabricImage, { transform }: ObjectEvents['moving']) {
    const { original } = transform;
    const full = fullCrop(img);
    const move = new Point(img.left - original.left, img.top - original.top).transform(
        util.invertTransform(img.calcTransformMatrix()),
        true,
    );
    img.set({
        left: original.left,
        top: original.top,
        cropX: clamp((original.cropX ?? 0) - move.x, 0, full.width - img.width),
        cropY: clamp((original.cropY ?? 0) - move.y, 0, full.height - img.height),
    });
}

function drawWholeFaint(img: FabricImage, ctx: CanvasRenderingContext2D) {
    const { width, height } = fullCrop(img);
    const x = -img.width / 2 - img.cropX;
    const y = -img.height / 2 - img.cropY;
    ctx.save();
    ctx.globalAlpha *= 0.35;
    ctx.drawImage(img.getElement(), x, y, width, height);
    ctx.restore();
}

/** Puts a picture in crop mode; returns the way out (its own handles come back). Safe to call once. */
export function enterCropMode(img: FabricImage): () => void {
    const { controls, padding, objectCaching, lockMovementX, lockMovementY } = img;
    img.set({ padding: 0, objectCaching: false, lockMovementX: false, lockMovementY: false });
    img.controls = cropControls();
    const offs = [
        img.on('moving', (e) => panInside(img, e)),
        // on the board only: never in a thumbnail or an export made meanwhile
        img.on('before:render', ({ ctx }) => {
            if (ctx === img.canvas?.getContext()) drawWholeFaint(img, ctx);
        }),
    ];
    img.setCoords();
    img.canvas?.requestRenderAll();
    return () => {
        offs.forEach((off) => off());
        img.set({ padding, objectCaching, lockMovementX, lockMovementY });
        img.controls = controls;
        img.setCoords();
        img.canvas?.requestRenderAll();
    };
}
