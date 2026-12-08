import { documentPages } from '@/lib/document/pageSetup';
import { useStore } from '@store';
import { applyTimelineAt, clipsReady } from '@/animation/clips';
import { parseAudioClips } from '@/animation/audio/audioClip';
import { downloadBlob } from '@/animation/exportVideo';
import type { ExportSettings } from '@/animation/exportRun';
import type { SceneSpec, Transition } from '@/animation/exportScenes';

/** A page without animation still shows in the video for this long. */
const STILL_MS = 2000;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Export > All pages as scenes (ROADMAP F4 8b, 2026-12-01): every page in order, one MP4. Pages are shown on the
 * board one after another while it renders; the open page and its playhead come back afterwards.
 */
export async function runScenesExport(
    settings: ExportSettings,
    transition: Transition,
    onProgress: (p: number) => void,
    signal?: AbortSignal,
): Promise<string> {
    const st = useStore.getState();
    const startPage = st.currentPageId;
    const startTime = st.currentTime;
    st.pause();
    const pages = documentPages(st.pages, startPage, st.pageRole);
    const scenes: SceneSpec[] = pages.map((page) => {
        const open = page.id === startPage;
        const duration = open ? st.animDuration : (page.animation?.duration ?? 0);
        const tracks = open ? st.tracks : (page.animation?.tracks ?? {});
        return {
            pageId: page.id,
            duration: Object.keys(tracks).length > 0 ? duration : STILL_MS,
            audio: open
                ? st.audioClips
                : parseAudioClips((page.animation as { audio?: unknown } | undefined)?.audio),
        };
    });
    try {
        const { renderScenesMp4 } = await import('@/animation/exportScenes');
        const canvas = st.canvas;
        if (!canvas) throw new Error('The board is not ready.');
        const blob = await renderScenesMp4({
            scenes,
            show: async (pageId) => {
                if (useStore.getState().currentPageId !== pageId)
                    await useStore.getState().switchPage(pageId);
                await nextFrame();
                const now = useStore.getState();
                if (!now.canvas) return null;
                now.canvas.discardActiveObject();
                const c = now.canvas;
                await clipsReady(c);
                return {
                    canvas: c,
                    renderFrame: (t) => applyTimelineAt(c, useStore.getState().tracks, t, false),
                };
            },
            width: settings.width || canvas.getWidth(),
            height: settings.height || canvas.getHeight(),
            fps: settings.fps ?? st.animFps,
            bitrate: settings.bitrate,
            background: settings.background,
            fit: settings.fit,
            transition,
            transitionMs: transition === 'cut' ? 0 : 500,
            signal,
            onProgress,
        });
        const file = `${settings.fileName || 'scenes'}.mp4`;
        downloadBlob(blob, file);
        return file;
    } finally {
        const now = useStore.getState();
        if (startPage && now.currentPageId !== startPage) await now.switchPage(startPage);
        useStore.getState().seek(startTime);
    }
}
