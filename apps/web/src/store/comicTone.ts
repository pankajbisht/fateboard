import { Pattern, type Canvas, type FabricObject } from 'fabric';
import { gradientToneTile, tonePatternMatrix, type ToneParams } from '@/lib/comic/screentone';

/**
 * The fill of a toned shape (Comic panel > Screentones): a repeating tile turned to the screen angle, or, for a
 * gradient tone (`fade` > 0, 2026-12-01), one picture the size of the shape (Fabric puts a pattern's origin at
 * the shape's top-left, so it lines up with the shape's box).
 */
export function tonePattern(
    canvas: Canvas,
    obj: FabricObject,
    p: ToneParams,
    tile: HTMLCanvasElement,
): Pattern {
    if (p.fade > 0) {
        const g = gradientToneTile(
            canvas.getElement().ownerDocument ?? document,
            p,
            obj.width ?? 1,
            obj.height ?? 1,
        );
        if (g)
            return new Pattern({
                source: g.tile,
                repeat: 'no-repeat',
                patternTransform: [1 / g.scale, 0, 0, 1 / g.scale, 0, 0],
            });
    }
    return new Pattern({
        source: tile,
        repeat: 'repeat',
        patternTransform: tonePatternMatrix(p.angle),
    });
}
