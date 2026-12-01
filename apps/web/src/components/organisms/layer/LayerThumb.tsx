import { memo, useEffect, useRef } from 'react';
import type { FabricObject } from 'fabric';
import { useStore } from '@store';

const W = 36;
const H = 26;
const REFRESH_MS = 400;

/**
 * A small picture of one page layer (Layers v2, 2026-12-01): its objects drawn at thumbnail size, redrawn a moment
 * after the canvas changes. Mask strokes show in red. Decorative (the row's name is the accessible name).
 */
export const LayerThumb = memo(function LayerThumb({ layerId }: { layerId: string }) {
    const canvas = useStore((s) => s.canvas);
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        if (!canvas) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const paint = () => {
            const el = ref.current;
            const ctx = el?.getContext('2d');
            if (!el || !ctx) return;
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            el.width = W * dpr;
            el.height = H * dpr;
            const k = Math.min(
                (W * dpr) / (canvas.getWidth() || 1),
                (H * dpr) / (canvas.getHeight() || 1),
            );
            ctx.setTransform(k, 0, 0, k, 0, 0);
            ctx.clearRect(0, 0, el.width / k, el.height / k);
            const objects = canvas
                .getObjects()
                .filter((o) => (o as FabricObject & { layerId?: string }).layerId === layerId);
            for (const o of objects) {
                if (!o.visible) continue;
                ctx.save();
                if ((o as FabricObject & { layerMask?: boolean }).layerMask) ctx.globalAlpha = 0.5;
                o.render(ctx);
                ctx.restore();
            }
        };
        const later = () => {
            clearTimeout(timer);
            timer = setTimeout(paint, REFRESH_MS);
        };
        paint();
        const offs = [
            canvas.on('object:added', later),
            canvas.on('object:removed', later),
            canvas.on('object:modified', later),
            canvas.on('path:created', later),
        ];
        return () => {
            clearTimeout(timer);
            offs.forEach((off) => off());
        };
    }, [canvas, layerId]);

    return (
        <canvas
            ref={ref}
            aria-hidden
            className="shrink-0 rounded-sm border border-line bg-[repeating-conic-gradient(var(--color-surface-strong)_0%_25%,var(--color-surface)_0%_50%)] bg-[length:8px_8px]"
            style={{ width: W, height: H }}
        />
    );
});
