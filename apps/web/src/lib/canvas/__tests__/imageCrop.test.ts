import { FabricImage, Point } from 'fabric';
import { describe, expect, it } from 'vitest';
import { cropByHandle, enterCropMode } from '../cropMode';
import { cropOf, croppable, fullCrop, ratioCrop, setCrop } from '../imageCrop';

const picture = (props: object = {}) => {
    const el = document.createElement('canvas');
    el.width = 400;
    el.height = 200;
    return new FabricImage(el, { left: 100, top: 50, originX: 'left', originY: 'top', ...props });
};
/** Where a pixel of the picture is on the page. */
const onPage = (img: FabricImage, x: number, y: number) =>
    new Point(x - img.cropX - img.width / 2, y - img.cropY - img.height / 2).transform(
        img.calcTransformMatrix(),
    );

describe('image crop', () => {
    it.each([{}, { angle: 30, scaleX: 0.5, scaleY: 2 }, { flipX: true, flipY: true }])(
        'what stays visible does not move on the page (%o)',
        (props) => {
            const img = picture(props);
            const before = onPage(img, 210, 120);
            setCrop(img, { cropX: 200, cropY: 100, width: 50, height: 40 });
            const after = onPage(img, 210, 120);
            expect(after.x).toBeCloseTo(before.x);
            expect(after.y).toBeCloseTo(before.y);
            setCrop(img, fullCrop(img)); // and back
            expect(cropOf(img)).toEqual({ cropX: 0, cropY: 0, width: 400, height: 200 });
            expect(onPage(img, 210, 120).x).toBeCloseTo(before.x);
        },
    );

    it('a ratio takes the largest part around what shows now, inside the picture', () => {
        const full = { cropX: 0, cropY: 0, width: 400, height: 200 };
        expect(ratioCrop(full, full, 1)).toEqual({ cropX: 100, cropY: 0, width: 200, height: 200 });
        const right = { cropX: 350, cropY: 0, width: 50, height: 200 };
        expect(ratioCrop(full, right, 1)).toEqual({
            cropX: 200,
            cropY: 0,
            width: 200,
            height: 200,
        });
        expect(ratioCrop(full, full, 4)).toEqual({ cropX: 0, cropY: 50, width: 400, height: 100 });
    });

    it('only an unlocked picture outside a group can be cropped', () => {
        expect(croppable(picture())).toBe(true);
        expect(croppable(Object.assign(picture(), { _locked: true }))).toBe(false);
        expect(croppable(null)).toBe(false);
    });
});

describe('crop handles', () => {
    it('the right edge follows the pointer and stops at the picture edge; the left one stays', () => {
        const img = picture({ scaleX: 0.5, scaleY: 0.5 }); // on the page: 100..300 × 50..150
        expect(cropByHandle(img, 1, 0, new Point(200, 70))).toMatchObject({ cropX: 0, width: 200 });
        expect(cropByHandle(img, 1, 0, new Point(900, 70))).toMatchObject({ cropX: 0, width: 400 });
        expect(cropByHandle(img, -1, 1, new Point(150, 100))).toEqual({
            cropX: 100,
            cropY: 0,
            width: 300,
            height: 100,
        });
        expect(cropByHandle(img, -1, 0, new Point(900, 70)).width).toBeGreaterThan(0);
    });

    it('a flipped picture is cropped on the side you drag', () => {
        const img = picture({ flipX: true });
        const next = cropByHandle(img, 1, 0, new Point(400, 60)); // 100 px off the right on the page
        expect(next).toMatchObject({ cropX: 100, width: 300 }); // = the picture's own left
        setCrop(img, next);
        expect(img.getBoundingRect().left).toBeCloseTo(100);
    });

    it('dragging the picture pans it inside the crop, which stays put', () => {
        const img = picture();
        setCrop(img, { cropX: 100, cropY: 0, width: 100, height: 200 });
        const leave = enterCropMode(img);
        const original = { left: img.left, top: img.top, cropX: 100, cropY: 0 };
        img.set({ left: img.left + 30, top: img.top + 30 });
        img.fire('moving', { transform: { target: img, original } } as never);
        expect([img.cropX, img.cropY]).toEqual([70, 0]);
        expect([img.left, img.top]).toEqual([original.left, original.top]);
        const crop = Object.keys(img.controls).length;
        leave();
        expect(crop).toBe(8);
        expect(img.controls).toHaveProperty('mtr'); // the rotate handle is back
    });
});
