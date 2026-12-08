import { Group, Point, type Canvas, type FabricObject } from 'fabric';
import { BRAND } from '@/lib/theme';
import { canEnterGroup, groupOf, partAt, refitParts } from '@/lib/canvas/groupEdit';
import { placedKind } from '@/lib/canvas/placedEditor';
import { screenScale } from '@/lib/canvas/screenScale';
import { canvasKeysBlocked } from '@/lib/keyboard/modalOpen';
import type { SliceCreator } from '../types';

/**
 * Editing inside a group (2026-12-03): double-click a group to pick its parts; Escape or a click outside goes back to
 * the whole group. Works on groups in groups. The rules for the tools are in lib/canvas/groupEdit.
 */
export interface GroupEditSlice {
    /** How many groups deep the edit is (0 = none). */
    groupEditDepth: number;
    /** Opens the selected (or given) group and picks the part at `point`; false when it has its own editor. */
    enterGroup: (group?: FabricObject | null, point?: { x: number; y: number }) => boolean;
    /** Back to the page; `select` picks the group that was open. */
    leaveGroup: (select?: boolean) => void;
}

type Peers = {
    canvas?: Canvas | null;
    activeTool?: string;
    openCharacterStudio?: () => Promise<void>;
    openSceneStudio?: () => Promise<void>;
};
type Open = Group & { toObject: Group['toObject'] };

export const createGroupEditSlice: SliceCreator<GroupEditSlice> = (set, get, store) => {
    const peers = () => get() as unknown as Peers;
    /** The open groups, outermost first. */
    let chain: Open[] = [];
    let busy = false;

    const open = (group: Open) => {
        group.set({ subTargetCheck: true, interactive: true });
        // "open" is how it is shown, not what is saved: no undo step for it, and no open group in a file
        group.toObject = function (this: Group, props?: never) {
            const saved = Group.prototype.toObject.call(this, props) as object;
            return { ...saved, subTargetCheck: false, interactive: false } as never;
        };
        group.getObjects().forEach((o) => o.setCoords());
        chain.push(group);
    };
    const close = (group: Open) => {
        delete (group as Partial<Open>).toObject;
        group.set({ subTargetCheck: false, interactive: false });
        group.setCoords();
    };
    const depth = () => set({ groupEditDepth: chain.length }, false, 'groupEdit/depth');
    const isInside = (o: FabricObject | null | undefined) => {
        const group = groupOf(o);
        return !!group && chain.includes(group as Open);
    };

    /** The selection moved: deeper groups close, and all of them when it left. */
    const onSelection = () => {
        if (busy || !chain.length) return;
        const active = peers().canvas?.getActiveObject();
        const group = groupOf(active);
        const at = group ? chain.indexOf(group as Open) : -1;
        if (at < 0) return get().leaveGroup(false);
        if (at === chain.length - 1) return;
        chain.splice(at + 1).forEach(close);
        depth();
    };

    const onKey = (e: KeyboardEvent) => {
        const active = peers().canvas?.getActiveObject() as { isEditing?: boolean } | undefined;
        if (e.key !== 'Escape' || !chain.length || canvasKeysBlocked() || active?.isEditing) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        get().leaveGroup();
    };

    const paint = (canvas: Canvas, ctx: CanvasRenderingContext2D) => {
        const group = chain.at(-1);
        if (!group || ctx !== canvas.getContext()) return;
        const [first, ...rest] = group.getCoords();
        ctx.save();
        ctx.transform(...canvas.viewportTransform);
        const px = 1 / screenScale(canvas);
        ctx.lineWidth = px;
        ctx.setLineDash([4 * px, 3 * px]);
        ctx.strokeStyle = BRAND.primary;
        ctx.beginPath();
        ctx.moveTo(first!.x, first!.y);
        rest.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
    };

    const bind = (canvas: Canvas) => [
        canvas.on('mouse:dblclick', ({ target, scenePoint }) => {
            if (peers().activeTool !== 'select') return;
            // a placed character or scene has its own editor, which reads the selection
            const placed = placedKind(target);
            if (placed && canvas.getActiveObject() === target) {
                if (placed === 'scene') void peers().openSceneStudio?.();
                else void peers().openCharacterStudio?.();
            } else if (canEnterGroup(target)) get().enterGroup(target, scenePoint);
        }),
        canvas.on('selection:created', onSelection),
        canvas.on('selection:updated', onSelection),
        canvas.on('selection:cleared', onSelection),
        canvas.on('object:modified', ({ target }) => {
            const group = groupOf(target);
            if (group && isInside(target)) refitParts(group); // typed sizes and nudges too, not only drags
        }),
        canvas.on('object:removed', ({ target }) => {
            if (chain[0] === target) get().leaveGroup(false); // undo, page switch, delete
        }),
        canvas.on('after:render', ({ ctx }) => paint(canvas, ctx)),
    ];

    let bound: Canvas | null = null;
    let offs: (() => void)[] = [];
    store?.subscribe?.((s: Peers) => {
        if (chain.length && s.activeTool !== 'select') get().leaveGroup(false);
        const canvas = s.canvas ?? null;
        if (canvas === bound) return;
        bound = canvas;
        offs.forEach((off) => off());
        chain = [];
        offs = canvas ? bind(canvas) : [];
    });

    return {
        groupEditDepth: 0,

        enterGroup: (given, point) => {
            const { canvas } = peers();
            const group = given ?? canvas?.getActiveObject();
            if (!canvas || !canEnterGroup(group)) return false;
            if (groupOf(group) && !isInside(group)) return false;
            if (!chain.length) window.addEventListener('keydown', onKey, true);
            open(group as Open);
            const part = (point && partAt(group, new Point(point.x, point.y))) ?? group.item(0);
            busy = true; // the group is deselected for its part: that is not leaving it
            try {
                canvas.discardActiveObject();
                if (part) canvas.setActiveObject(part);
            } finally {
                busy = false;
            }
            depth();
            canvas.requestRenderAll();
            return true;
        },

        leaveGroup: (select = true) => {
            if (!chain.length) return;
            const { canvas } = peers();
            const outer = chain[0]!;
            const left = chain;
            chain = []; // first: the selection below comes back here
            left.reverse().forEach(close);
            window.removeEventListener('keydown', onKey, true);
            depth();
            if (!canvas) return;
            if (select && canvas.getObjects().includes(outer)) canvas.setActiveObject(outer);
            canvas.requestRenderAll();
        },
    };
};
