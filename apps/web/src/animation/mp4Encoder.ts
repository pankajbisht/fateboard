import type { Mp4Audio } from './audio/mp4Audio';
import { WEBCODECS_UNSUPPORTED, abortError, supportsWebCodecs, yieldToUi } from './exportVideo';

/**
 * The frame-exact MP4 writer (WebCodecs H.264 + mp4-muxer), shared by the one-page export and scenes (2026-12-01).
 * `paint(i)` puts frame i on `out`; the encoder reads `out` right after. Rejects with WEBCODECS_UNSUPPORTED when
 * the browser cannot encode, with an AbortError when cancelled.
 */
export interface Mp4Job {
    out: HTMLCanvasElement;
    fps: number;
    bitrate: number;
    total: number;
    paint: (i: number) => Promise<void> | void;
    audio?: Mp4Audio | null;
    signal?: AbortSignal;
    onProgress?: (p: number) => void;
}

export async function encodeMp4(job: Mp4Job): Promise<Blob> {
    if (!supportsWebCodecs()) throw new Error(WEBCODECS_UNSUPPORTED);
    const { out, fps, bitrate, total, signal, onProgress, audio } = job;
    const { width, height } = out;

    let muxerLib: typeof import('mp4-muxer');
    try {
        muxerLib = await import('mp4-muxer');
    } catch {
        throw new Error(WEBCODECS_UNSUPPORTED);
    }
    // Baseline first: it has no B-frames. Main / High may reorder frames (Firefox on Linux does, via x264), and
    // mp4-muxer then throws "Timestamps must be monotonically increasing" (BUG-307).
    let codec: string | null = null;
    for (const c of ['avc1.42003e', 'avc1.42001f', 'avc1.4d0033', 'avc1.640033']) {
        const res = await VideoEncoder.isConfigSupported({
            codec: c,
            width,
            height,
            bitrate,
            framerate: fps,
        });
        if (res.supported) {
            codec = c;
            break;
        }
    }
    if (!codec) throw new Error(WEBCODECS_UNSUPPORTED);

    const target = new muxerLib.ArrayBufferTarget();
    const muxer = new muxerLib.Muxer({
        target,
        video: { codec: 'avc', width, height, frameRate: fps },
        ...(audio ? { audio: audio.config } : {}),
        fastStart: 'in-memory',
    });
    let encoderError: Error | null = null;
    const encoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => (encoderError = e instanceof Error ? e : new Error(String(e))),
    });
    encoder.configure({ codec, width, height, bitrate, framerate: fps });
    const frameUs = 1_000_000 / fps;

    try {
        for (let i = 0; i < total; i++) {
            if (signal?.aborted) throw abortError();
            if (encoderError) throw encoderError;
            await job.paint(i);
            const frame = new VideoFrame(out, {
                timestamp: Math.round(i * frameUs),
                duration: Math.round(frameUs),
            });
            encoder.encode(frame, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 });
            frame.close();
            while (encoder.encodeQueueSize > 6) await yieldToUi(); // back-pressure
            if (i % 3 === 0) {
                onProgress?.(i / total);
                await yieldToUi();
            }
        }
        await encoder.flush();
        if (encoderError) throw encoderError;
        if (audio) await audio.encode((chunk, meta) => muxer.addAudioChunk(chunk, meta), signal);
        if (signal?.aborted) throw abortError();
        muxer.finalize();
        onProgress?.(1);
        return new Blob([target.buffer], { type: 'video/mp4' });
    } finally {
        if (encoder.state !== 'closed') encoder.close();
    }
}
