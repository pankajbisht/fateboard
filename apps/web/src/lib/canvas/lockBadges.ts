import { util, type Canvas, type FabricObject } from 'fabric';

/** Padlock badge drawn on the canvas (replaces the old text-object icon, which leaked into
 *  exports, undo history and the z-order). Called from the after:render listener. */
export function drawLockBadges(canvas: Canvas, ctx: CanvasRenderingContext2D) {
    const vpt = canvas.viewportTransform;
    canvas.getObjects().forEach((o: FabricObject & { _locked?: boolean }) => {
        if (!o._locked || o.visible === false || !o.aCoords) return;
        const p = util.transformPoint(o.aCoords.tr, vpt);
        const x = p.x - 14;
        const y = p.y + 14;
        ctx.save();
        ctx.fillStyle = 'rgba(24,24,27,0.88)';
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.fillStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y - 2, 3, Math.PI, 0);
        ctx.stroke();
        ctx.fillRect(x - 4, y - 1.5, 8, 6);
        ctx.restore();
    });
}
