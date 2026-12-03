/**
 * Image crop: the part of a picture an image object shows (Fabric `cropX` / `cropY` / `width` / `height`, in the
 * picture's own pixels). The picture itself is never cut, so a crop can always be changed or reset.
 */
import { FabricImage, Point, type FabricObject } from 'fabric';

export interface CropRect {
    cropX: number;
    cropY: number;
    width: number;
    height: number;
}

export const isImage = (o: unknown): o is FabricImage => o instanceof FabricImage;

export const cropOf = (img: FabricImage): CropRect => ({
    cropX: img.cropX,
    cropY: img.cropY,
    width: img.width,
    height: img.height,
});

export const fullCrop = (img: FabricImage): CropRect => {
    const { width, height } = img.getElement() as HTMLImageElement | HTMLCanvasElement;
    return { cropX: 0, cropY: 0, width, height };
};

/** The largest part of the picture with this ratio (width / height), around the middle of what shows now. */
export function ratioCrop(full: CropRect, now: CropRect, ratio: number): CropRect {
    const width = Math.min(full.width, full.height * ratio);
    const height = width / ratio;
    const inside = (middle: number, size: number, max: number) =>
        Math.min(Math.max(middle - size / 2, 0), max - size);
    return {
        cropX: inside(now.cropX + now.width / 2, width, full.width),
        cropY: inside(now.cropY + now.height / 2, height, full.height),
        width,
        height,
    };
}

/** Shows this part; what stays visible does not move on the page (scale, rotation and flips included). */
export function setCrop(img: FabricImage, next: CropRect): void {
    const before = cropOf(img);
    const shift = new Point(
        next.cropX + next.width / 2 - before.cropX - before.width / 2,
        next.cropY + next.height / 2 - before.cropY - before.height / 2,
    ).transform(img.calcTransformMatrix(), true);
    const center = img.getCenterPoint().add(shift);
    img.set(next);
    img.setPositionByOrigin(center, 'center', 'center');
    img.setCoords();
}

/** Can this object be cropped: one unlocked picture that is not inside a group. */
export const croppable = (o: FabricObject | null | undefined): o is FabricImage =>
    isImage(o) && !o.group && !(o as FabricImage & { _locked?: boolean })._locked;
