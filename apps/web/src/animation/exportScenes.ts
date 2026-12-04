import type { Canvas } from 'fabric';
import type { AudioClip } from './audio/audioClip';
import { makeCompositor, type ExportFit } from './exportVideo';

/**
 * Scenes (ROADMAP F4 8b, 2026-12-01): every page played in order as one MP4, each with its own animation, camera
 * move and sound, joined by a cut, a fade or a slide. The caller shows each page on the board (`show`), so pages
 * draw exactly as they look (layers, masters, comic panels); the frames go through the shared MP4 writer.
 */
export type Transition = 'cut' | 'fade' | 'slide';

export interface SceneSpec {
    pageId: string;
    /** ms of this page's timeline that play */
    duration: number;
    /** this page's sound clips (times on its own timeline) */
    audio: readonly AudioClip[];
}

export interface ScenesOptions {
    scenes: readonly SceneSpec[];
    /** Shows a page on the board; returns its canvas and how to put its timeline at a time (ms). */
    show: (pageId: string) => Promise<{ canvas: Canvas; renderFrame: (t: number) => void } | null>;
    width: number;
    height: number;
    fps: number;
    bitrate: number;
    background: string;
    fit?: ExportFit;
    transition: Transition;
    transitionMs: number;
    signal?: AbortSignal;
    onProgress?: (p: number) => void;
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const smooth = (t: number) => t * t * (3 - 2 * t);

/** The scenes' frame counts and first frames (the timeline of the whole video). */
export function sceneFrames(scenes: readonly SceneSpec[], fps: number) {
    const counts = scenes.map((s) => Math.max(1, Math.floor((s.duration / 1000) * fps) + 1));
    const starts: number[] = [];
    let total = 0;
    for (const n of counts) {
        starts.push(total);
        total += n;
    }
    return { counts, starts, total };
}

/** Every scene's sound moved to where its scene starts in the video. */
export const scenesAudio = (
    scenes: readonly SceneSpec[],
    starts: number[],
    fps: number,
): AudioClip[] =>
    scenes.flatMap((s, k) =>
        s.audio.map((c) => ({ ...c, start: c.start + (starts[k] * 1000) / fps })),
    );

export async function renderScenesMp4(o: ScenesOptions): Promise<Blob> {
    if (o.scenes.length === 0) throw new Error('There is no page to export.');
    const [{ encodeMp4 }, { prepareMp4Audio }] = await Promise.all([
        import('./mp4Encoder'),
        import('./audio/mp4Audio'),
    ]);
    const width = even(o.width);
    const height = even(o.height);
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('Could not create a 2D context for export.');

    const { counts, starts, total } = sceneFrames(o.scenes, o.fps);
    const audio = await prepareMp4Audio(
        scenesAudio(o.scenes, starts, o.fps),
        0,
        (total * 1000) / o.fps,
    );

    type Live = {
        k: number;
        comp: ReturnType<typeof makeCompositor>;
        renderFrame: (t: number) => void;
    };
    let live: Live | null = null;
    let prev: HTMLCanvasElement | null = null; // the previous scene's last frame, during a transition

    const sceneOf = (i: number) => {
        let k = 0;
        while (k + 1 < starts.length && starts[k + 1] <= i) k++;
        return k;
    };

    const paint = async (i: number) => {
        const k = sceneOf(i);
        const j = i - starts[k];
        if (!live || live.k !== k) {
            if (live) {
                prev = document.createElement('canvas');
                prev.width = width;
                prev.height = height;
                prev.getContext('2d')?.drawImage(out, 0, 0);
                live.comp.release();
                live = null;
            }
            const shown = await o.show(o.scenes[k].pageId);
            if (!shown) throw new Error('A page could not be shown for the export.');
            const comp = makeCompositor(shown.canvas, width, height, o.background, false, o.fit);
            live = { k, comp, renderFrame: shown.renderFrame };
        }
        const span = Math.max(1, o.scenes[k].duration);
        const t = Math.min(span, (j * 1000) / o.fps);
        live.renderFrame(t);
        live.comp.draw(t / span, j);

        const into = (j * 1000) / o.fps;
        ctx.clearRect(0, 0, width, height);
        if (prev && o.transition !== 'cut' && into < o.transitionMs) {
            const p = smooth(into / Math.max(1, o.transitionMs));
            if (o.transition === 'fade') {
                ctx.drawImage(prev, 0, 0);
                ctx.globalAlpha = p;
                ctx.drawImage(live.comp.out, 0, 0);
                ctx.globalAlpha = 1;
            } else {
                ctx.drawImage(prev, -p * width, 0);
                ctx.drawImage(live.comp.out, (1 - p) * width, 0);
            }
        } else {
            ctx.drawImage(live.comp.out, 0, 0);
            if (prev && into >= o.transitionMs) {
                prev.width = 0;
                prev.height = 0;
                prev = null;
            }
        }
        if (j === counts[k] - 1) o.onProgress?.((i + 1) / total);
    };

    try {
        return await encodeMp4({
            out,
            fps: o.fps,
            bitrate: o.bitrate,
            total,
            paint,
            audio,
            signal: o.signal,
            onProgress: o.onProgress,
        });
    } finally {
        (live as Live | null)?.comp.release();
        out.width = 0;
        out.height = 0;
    }
}
