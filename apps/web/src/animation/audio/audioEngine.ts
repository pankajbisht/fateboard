import { dataUrlBytes, type AudioClip } from './audioClip';

/**
 * Sound for the timeline (2026-12-01): decoding (cached per sound), live playback that follows the animation
 * clock, a peak list for waveforms, and the offline mix an export writes. Web Audio only: no <audio> element,
 * so the CSP needs no `data:` media source.
 */
let context: AudioContext | null = null;
const decoded = new Map<string, Promise<AudioBuffer | null>>();

const ctx = () => (context ??= new AudioContext());

/** The decoded sound of `src` (decoded once). Null when the browser cannot read it. */
export function decodeSound(src: string): Promise<AudioBuffer | null> {
    let pending = decoded.get(src);
    if (!pending) {
        const bytes = dataUrlBytes(src);
        pending = ctx()
            .decodeAudioData(
                bytes.buffer.slice(
                    bytes.byteOffset,
                    bytes.byteOffset + bytes.byteLength,
                ) as ArrayBuffer,
            )
            .catch((error: unknown) => {
                console.error('[audio] could not decode a sound:', error);
                return null;
            });
        decoded.set(src, pending);
    }
    return pending;
}

/** Peaks (0 … 1) of `count` slices of the clip's playing part, for its waveform. */
export async function soundPeaks(clip: AudioClip, count: number): Promise<number[]> {
    const buffer = await decodeSound(clip.src);
    if (!buffer || count < 1) return [];
    const data = buffer.getChannelData(0);
    const from = Math.floor((clip.offset / 1000) * buffer.sampleRate);
    const to = Math.min(data.length, from + Math.floor((clip.duration / 1000) * buffer.sampleRate));
    const step = Math.max(1, Math.floor((to - from) / count));
    const peaks: number[] = [];
    for (let i = 0; i < count; i++) {
        let peak = 0;
        const end = Math.min(to, from + (i + 1) * step);
        for (let j = from + i * step; j < end; j += 4) peak = Math.max(peak, Math.abs(data[j]));
        peaks.push(Math.min(1, peak));
    }
    return peaks;
}

/** Plays every audible clip from timeline time `at` (ms) on `context`'s `destination`; returns a stop function. */
async function schedule(
    audio: BaseAudioContext,
    destination: AudioNode,
    clips: readonly AudioClip[],
    at: number,
    until = Infinity,
): Promise<() => void> {
    const sources: AudioBufferSourceNode[] = [];
    const now = audio.currentTime;
    for (const clip of clips) {
        if (clip.muted || clip.volume <= 0) continue;
        const end = Math.min(clip.start + clip.duration, until);
        if (end <= at) continue;
        const buffer = await decodeSound(clip.src);
        if (!buffer) continue;
        const source = audio.createBufferSource();
        source.buffer = buffer;
        const gain = audio.createGain();
        gain.gain.value = clip.volume;
        source.connect(gain).connect(destination);
        const delay = Math.max(0, clip.start - at) / 1000;
        const into = (clip.offset + Math.max(0, at - clip.start)) / 1000;
        const length = (end - Math.max(at, clip.start)) / 1000;
        if (length <= 0) continue;
        source.start(now + delay, into, length);
        sources.push(source);
    }
    return () => {
        for (const s of sources) {
            try {
                s.stop();
            } catch {
                /* not started yet or already ended */
            }
            s.disconnect();
        }
    };
}

/** Live playback from `at` ms. Resolves to a stop function. */
export async function playSounds(clips: readonly AudioClip[], at: number): Promise<() => void> {
    const audio = ctx();
    if (audio.state === 'suspended') await audio.resume().catch(() => undefined);
    return schedule(audio, audio.destination, clips, at);
}

/** The mix of [from, to) ms as one stereo buffer (export). Null when nothing is audible. */
export async function mixdown(
    clips: readonly AudioClip[],
    from: number,
    to: number,
    sampleRate = 48_000,
): Promise<AudioBuffer | null> {
    const audible = clips.filter(
        (c) => !c.muted && c.volume > 0 && c.start < to && c.start + c.duration > from,
    );
    if (audible.length === 0 || to <= from) return null;
    const frames = Math.ceil(((to - from) / 1000) * sampleRate);
    const offline = new OfflineAudioContext(2, frames, sampleRate);
    await schedule(offline, offline.destination, audible, from, to);
    return offline.startRendering();
}

/**
 * A live stream for the realtime WebM / MP4 recorder: its audio track exists now (the recorder is made with it);
 * `start()` plays the mix from `at` ms into it when recording starts. Null when nothing is audible.
 */
export async function soundStream(
    clips: readonly AudioClip[],
    at: number,
): Promise<{ track: MediaStreamTrack; start: () => Promise<void>; stop: () => void } | null> {
    if (!clips.some((c) => !c.muted && c.volume > 0)) return null;
    const audio = ctx();
    if (audio.state === 'suspended') await audio.resume().catch(() => undefined);
    const destination = audio.createMediaStreamDestination();
    // decode before recording starts, so the sound is not late
    await Promise.all(clips.map((c) => decodeSound(c.src)));
    let stopSounds = () => {};
    return {
        track: destination.stream.getAudioTracks()[0],
        start: async () => {
            stopSounds = await schedule(audio, destination, clips, at);
        },
        stop: () => {
            stopSounds();
            destination.disconnect();
        },
    };
}
