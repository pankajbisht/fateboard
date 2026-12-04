import { useEffect, useRef, useState } from 'react';
import { clipFrames } from '@/scene/clips/clipFrames';
import { nearestFrame, paintFrame, type ClipEntry } from '@/scene/clips/frameCache';
import type { ClipRecipe } from '@/scene/clips/recipe';

const reducedMotion = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Paints frame i of the clip into the canvas, fitted and centred. */
function paint(c: HTMLCanvasElement, e: ClipEntry, i: number) {
    const ctx = c.getContext('2d');
    const m = e.meta;
    if (!ctx || !m) return;
    const k = Math.min(c.width / m.width, c.height / m.height);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate((c.width - m.width * k) / 2, (c.height - m.height * k) / 2);
    ctx.scale(k, k);
    paintFrame(ctx, e, i, 1);
    ctx.restore();
}

/**
 * The studio's animation preview (docs/COMBAT_PACK.md §10): plays a clip from the shared frame cache, the frames the
 * page clip uses too, so placing a previewed clip costs nothing. One canvas and one drawImage per new frame: the
 * page stays responsive while the rest of the frames are drawn (frames not drawn yet hold the one before). With
 * reduced motion it plays once, when every frame is drawn, and stops on the last.
 */
export function ClipPreview({ recipe, label }: { recipe: ClipRecipe; label: string }) {
    const box = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const [state, setState] = useState({ ready: 0, count: 0, failed: false });

    useEffect(() => {
        const cache = clipFrames();
        const e = cache.get(recipe);
        const once = reducedMotion();
        let t0 = performance.now();
        let shown = -1;
        let dirty = true;
        let raf = 0;
        let playedOnce = false;
        const tick = (now: number) => {
            raf = 0;
            const c = canvas.current;
            const m = e.meta;
            if (c && m) {
                let i = Math.floor(((now - t0) * m.fps) / 1000);
                if (once) i = e.status === 'ready' ? Math.min(i, m.count - 1) : 0;
                else i %= m.count;
                const k = nearestFrame(e, i);
                if (k >= 0 && (k !== shown || dirty)) {
                    paint(c, e, i);
                    shown = k;
                    dirty = false;
                }
                if (once && e.status === 'ready' && i === m.count - 1) {
                    playedOnce = true;
                    return;
                }
            }
            raf = requestAnimationFrame(tick);
        };
        const wake = () => {
            if (!raf && !playedOnce) raf = requestAnimationFrame(tick);
        };
        const off = cache.subscribe(e.key, () => {
            setState({ ready: e.ready, count: e.meta?.count ?? 0, failed: e.status === 'error' });
            // reduced motion: the one play starts when every frame is there
            if (once && e.status === 'ready' && !playedOnce) t0 = performance.now();
            dirty = true;
            wake();
        });
        setState({ ready: e.ready, count: e.meta?.count ?? 0, failed: e.status === 'error' });
        const fit = () => {
            const c = canvas.current;
            const b = box.current;
            if (!c || !b) return;
            const dpr = window.devicePixelRatio || 1;
            c.width = Math.max(1, Math.round(b.clientWidth * dpr));
            c.height = Math.max(1, Math.round(b.clientHeight * dpr));
            dirty = true;
            if (playedOnce && e.meta) paint(c, e, e.meta.count - 1);
            wake();
        };
        const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
        if (box.current) ro?.observe(box.current);
        fit();
        return () => {
            off();
            ro?.disconnect();
            if (raf) cancelAnimationFrame(raf);
        };
    }, [recipe]);

    const drawing = !state.failed && (state.count === 0 || state.ready < state.count);
    return (
        <div ref={box} className="relative h-full w-full">
            <canvas ref={canvas} role="img" aria-label={label} className="h-full w-full" />
            <p
                role="status"
                className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-surface/90 px-2 py-0.5 text-xs text-ink-muted empty:hidden"
            >
                {state.failed
                    ? 'This animation could not be drawn.'
                    : drawing
                      ? `Drawing frames… ${state.ready} / ${state.count || '…'}`
                      : ''}
            </p>
        </div>
    );
}

export default ClipPreview;
