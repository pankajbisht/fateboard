import type { AudioClip } from './audioClip';
import { mixdown } from './audioEngine';

/**
 * The audio track of a frame-exact MP4 (2026-12-01): the timeline's clips mixed offline for the export range,
 * encoded with WebCodecs (AAC where the browser has it, else Opus) and handed to mp4-muxer. Null when nothing is
 * audible or the browser has no audio encoder (the video is still exported, silent).
 */
const SAMPLE_RATE = 48_000;
const CHANNELS = 2;
const BITRATE = 160_000;
const FRAME = 1024; // samples per AudioData

type MuxerAudio = { codec: 'aac' | 'opus'; numberOfChannels: number; sampleRate: number };
type ChunkSink = (chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void;

export interface Mp4Audio {
    /** the muxer's `audio` option */
    config: MuxerAudio;
    /** encodes the whole mix into `sink`; rejects on an encoder error */
    encode: (sink: ChunkSink, signal?: AbortSignal) => Promise<void>;
}

export async function prepareMp4Audio(
    clips: readonly AudioClip[] | undefined,
    from: number,
    to: number,
): Promise<Mp4Audio | null> {
    if (!clips?.length || typeof AudioEncoder === 'undefined') return null;
    let picked: { muxer: 'aac' | 'opus'; codec: string } | null = null;
    for (const c of [
        { muxer: 'aac' as const, codec: 'mp4a.40.2' },
        { muxer: 'opus' as const, codec: 'opus' },
    ]) {
        const ok = await AudioEncoder.isConfigSupported({
            codec: c.codec,
            sampleRate: SAMPLE_RATE,
            numberOfChannels: CHANNELS,
            bitrate: BITRATE,
        }).catch(() => ({ supported: false }));
        if (ok.supported) {
            picked = c;
            break;
        }
    }
    if (!picked) return null;
    const mix = await mixdown(clips, from, to, SAMPLE_RATE);
    if (!mix) return null;
    const codec = picked.codec;

    return {
        config: { codec: picked.muxer, numberOfChannels: CHANNELS, sampleRate: SAMPLE_RATE },
        encode: async (sink, signal) => {
            let failure: Error | null = null;
            const encoder = new AudioEncoder({
                output: sink,
                error: (e) => (failure = e instanceof Error ? e : new Error(String(e))),
            });
            encoder.configure({
                codec,
                sampleRate: SAMPLE_RATE,
                numberOfChannels: CHANNELS,
                bitrate: BITRATE,
            });
            const left = mix.getChannelData(0);
            const right = mix.numberOfChannels > 1 ? mix.getChannelData(1) : left;
            for (let i = 0; i < mix.length; i += FRAME) {
                if (signal?.aborted || failure) break;
                const n = Math.min(FRAME, mix.length - i);
                const planar = new Float32Array(n * CHANNELS);
                planar.set(left.subarray(i, i + n), 0);
                planar.set(right.subarray(i, i + n), n);
                const data = new AudioData({
                    format: 'f32-planar',
                    sampleRate: SAMPLE_RATE,
                    numberOfFrames: n,
                    numberOfChannels: CHANNELS,
                    timestamp: Math.round((i / SAMPLE_RATE) * 1_000_000),
                    data: planar,
                });
                encoder.encode(data);
                data.close();
            }
            await encoder.flush();
            encoder.close();
            if (failure) throw failure;
        },
    };
}
