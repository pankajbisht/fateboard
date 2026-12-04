import { Control, Point, util, type Canvas, type FabricObject, type Path } from 'fabric';
import { balloonPathD, tailTipOf, TAILED_BALLOONS, type TailPt } from '@/lib/comic/balloonTail';

/**
 * Draggable balloon tails (manga kit v2, 2026-12-01): a selected speech balloon shows a round handle at its tail
 * tip; dragging it rebuilds the balloon's outline (`lib/comic/balloonTail`) and keeps the body where it was.
 * The tip is kept on the balloon (`balloonTail`, CUSTOM_PROPS); the outline itself is saved with the shape.
 * Releasing the handle fires `object:modified` (one undo step, autosave).
 */
type Balloon = FabricObject & {
    balloonType?: string;
    balloonTail?: TailPt;
    __box?: FabricObject;
    getObjects?: () => FabricObject[];
    triggerLayout?: () => void;
};

const isTailed = (o: unknown): o is Balloon =>
    !!o &&
    typeof (o as Balloon).balloonType === 'string' &&
    !!TAILED_BALLOONS[(o as Balloon).balloonType!];

const boxOf = (g: Balloon): Path | undefined => {
    const box = g.__box ?? g.getObjects?.()[0];
    return box && 'pathOffset' in box ? (box as Path) : undefined;
};

/** Authoring-box point → the group's own plane. */
function toLocal(box: Path, p: TailPt): Point {
    const c = box.getRelativeCenterPoint();
    return new Point(
        (p.x - box.pathOffset.x) * box.scaleX + c.x,
        (p.y - box.pathOffset.y) * box.scaleY + c.y,
    );
}

function toAuthoring(box: Path, local: Point): TailPt {
    const c = box.getRelativeCenterPoint();
    return {
        x: (local.x - c.x) / (box.scaleX || 1) + box.pathOffset.x,
        y: (local.y - c.y) / (box.scaleY || 1) + box.pathOffset.y,
    };
}

/** Moves the tail tip of a tailed balloon (authoring units). True when the outline changed. */
export function setBalloonTail(g: Balloon, tip: TailPt): boolean {
    const box = boxOf(g);
    const d = g.balloonType ? balloonPathD(g.balloonType, tip) : null;
    if (!box || !d) return false;
    const center = box.getRelativeCenterPoint();
    const before = box.pathOffset.clone();
    box._setPath(d, false);
    const after = box.pathOffset;
    // the new outline's box moved: shift it so the body stays where it was
    box.setRelativeXY(
        new Point(
            center.x + (after.x - before.x) * box.scaleX,
            center.y + (after.y - before.y) * box.scaleY,
        ),
        'center',
        'center',
    );
    box.setCoords();
    box.dirty = true;
    g.balloonTail = tip;
    g.triggerLayout?.();
    g.setCoords();
    return true;
}

const tipOf = (g: Balloon) => tailTipOf(g.balloonType ?? '', g.balloonTail);

/** Made on first use: nothing Fabric is built when the store module loads. */
let tailControl: Control | null = null;
const control = (): Control =>
    (tailControl ??= new Control({
        actionName: 'balloonTail',
        cursorStyle: 'crosshair',
        sizeX: 14,
        sizeY: 14,
        positionHandler: (_dim, _matrix, target) => {
            const g = target as Balloon;
            const box = boxOf(g);
            const tip = tipOf(g);
            if (!box || !tip) return new Point(-1e5, -1e5);
            const scene = util.transformPoint(toLocal(box, tip), g.calcTransformMatrix());
            const vpt = g.canvas?.viewportTransform;
            return vpt ? util.transformPoint(scene, vpt) : scene;
        },
        actionHandler: (_e, transform, x, y) => {
            const g = transform.target as Balloon;
            const box = boxOf(g);
            if (!box) return false;
            const local = util.transformPoint(
                new Point(x, y),
                util.invertTransform(g.calcTransformMatrix()),
            );
            return setBalloonTail(g, toAuthoring(box, local));
        },
        render: (ctx, left, top) => {
            ctx.save();
            ctx.beginPath();
            ctx.arc(left, top, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#0a60d6';
            ctx.lineWidth = 2;
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        },
    }));

/** Gives a selected tailed balloon its tail handle. Returns the unbind function. */
export function bindBalloonTails(canvas: Canvas): () => void {
    const attach = () => {
        const o = canvas.getActiveObject();
        if (!isTailed(o) || o.controls.balloonTail) return;
        o.controls = { ...o.controls, balloonTail: control() };
        o.setCoords();
        canvas.requestRenderAll();
    };
    const offs = [canvas.on('selection:created', attach), canvas.on('selection:updated', attach)];
    return () => offs.forEach((off) => off());
}
