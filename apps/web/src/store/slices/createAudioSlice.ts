import {
    MAX_CLIP_BYTES,
    MAX_PAGE_AUDIO_BYTES,
    dataUrlSize,
    newAudioId,
    parseAudioClips,
    type AudioClip,
} from '@/animation/audio/audioClip';
import type { ToastOptions } from './createDialogSlice';
import type { SliceCreator } from '../types';

/**
 * Audio track (ROADMAP F4 8a, 2026-12-01): the open page's sound clips. Saved with the page's animation
 * (`getAudioData` / `loadAudioClips`, called by the Animation slice's get / loadAnimationData), played with the
 * timeline (follows `isPlaying` / `currentTime`), mixed into MP4 / WebM exports (ExportSection passes them).
 */
export interface AudioSlice {
    audioClips: AudioClip[];
    audioRecording: boolean;
    /** Adds a sound file at the playhead. False when it is not a sound, too big, or unreadable. */
    addAudioFile: (file: File) => Promise<boolean>;
    /** Records from the microphone (asks for permission); `stopAudioRecording` adds the clip at the playhead. */
    startAudioRecording: () => Promise<boolean>;
    stopAudioRecording: () => void;
    updateAudioClip: (id: string, patch: Partial<Omit<AudioClip, 'id' | 'src'>>) => void;
    /** Removes a clip; a toast offers Undo. */
    removeAudioClip: (id: string) => void;
    /** The page's sound for its saved animation (nothing when there is none). */
    getAudioData: () => { audio?: AudioClip[] };
    loadAudioClips: (raw: unknown) => void;
}

type Peers = AudioSlice & {
    currentTime?: number;
    isPlaying?: boolean;
    persist?: () => void;
    showToast?: (o: ToastOptions) => void;
};

const readDataUrl = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });

const engine = () => import('@/animation/audio/audioEngine');

export const createAudioSlice: SliceCreator<AudioSlice> = (set, get, store) => {
    const peers = () => get() as Peers;
    const toast = (message: string) => peers().showToast?.({ message });
    const changed = (audioClips: AudioClip[]) => {
        set({ audioClips }, false, 'audio/clips');
        peers().persist?.();
    };

    /** A new clip from a sound `data:` URL, at the playhead. */
    const addClip = async (src: string, name: string): Promise<boolean> => {
        const size = dataUrlSize(src);
        const used = get().audioClips.reduce((n, c) => n + dataUrlSize(c.src), 0);
        if (size > MAX_CLIP_BYTES || used + size > MAX_PAGE_AUDIO_BYTES) {
            toast(
                'That sound is too big (15 MB a file, 40 MB a page). Try a shorter or compressed file.',
            );
            return false;
        }
        const buffer = await (await engine()).decodeSound(src);
        if (!buffer) {
            toast(`"${name}" could not be read as a sound.`);
            return false;
        }
        const clip: AudioClip = {
            id: newAudioId(),
            name: name.slice(0, 120),
            src,
            start: Math.max(0, Math.round(peers().currentTime ?? 0)),
            offset: 0,
            duration: Math.max(1, Math.round(buffer.duration * 1000)),
            volume: 1,
            muted: false,
        };
        changed([...get().audioClips, clip]);
        return true;
    };

    // live playback follows the animation clock: start on play, restart after a jump (seek, loop), stop on pause
    let stop: (() => void) | null = null;
    let anchor = { time: 0, at: 0 };
    let starting = false;
    const halt = () => {
        stop?.();
        stop = null;
    };
    const begin = (time: number) => {
        halt();
        anchor = { time, at: performance.now() };
        starting = true;
        void engine()
            .then((m) => m.playSounds(get().audioClips, time))
            .then((s) => {
                starting = false;
                if (peers().isPlaying) stop = s;
                else s();
            })
            .catch((err) => {
                starting = false;
                console.error('[audio] playback failed', err);
            });
    };
    store?.subscribe?.((next: Peers, prev: Peers) => {
        if (!next.audioClips?.length && !stop) return;
        if (next.isPlaying && !prev.isPlaying) begin(next.currentTime ?? 0);
        else if (!next.isPlaying && prev.isPlaying) halt();
        else if (next.isPlaying && next.currentTime !== prev.currentTime && !starting) {
            const expected = anchor.time + (performance.now() - anchor.at);
            if (Math.abs((next.currentTime ?? 0) - expected) > 250) begin(next.currentTime ?? 0);
        } else if (next.isPlaying && next.audioClips !== prev.audioClips)
            begin(next.currentTime ?? 0);
    });

    let recorder: MediaRecorder | null = null;

    return {
        audioClips: [],
        audioRecording: false,

        addAudioFile: async (file) => {
            if (!file.type.startsWith('audio/')) {
                toast(`"${file.name}" is not a sound file.`);
                return false;
            }
            if (file.size > MAX_CLIP_BYTES) {
                toast('That sound is too big (15 MB a file).');
                return false;
            }
            try {
                return await addClip(await readDataUrl(file), file.name.replace(/\.[^.]+$/, ''));
            } catch (err) {
                console.error('[audio] could not add the file', err);
                toast('Could not add that sound.');
                return false;
            }
        },

        startAudioRecording: async () => {
            if (recorder) return true;
            try {
                const media = await navigator.mediaDevices.getUserMedia({ audio: true });
                const chunks: Blob[] = [];
                const rec = new MediaRecorder(media);
                rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
                rec.onstop = () => {
                    media.getTracks().forEach((t) => t.stop());
                    recorder = null;
                    set({ audioRecording: false }, false, 'audio/recording');
                    const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
                    void readDataUrl(blob)
                        .then((src) => addClip(src, `Recording ${get().audioClips.length + 1}`))
                        .catch((err) => console.error('[audio] recording not kept', err));
                };
                rec.start();
                recorder = rec;
                set({ audioRecording: true }, false, 'audio/recording');
                return true;
            } catch (err) {
                console.error('[audio] microphone not available', err);
                toast('The microphone is not available (permission refused or no microphone).');
                return false;
            }
        },

        stopAudioRecording: () => {
            if (recorder?.state === 'recording') recorder.stop();
        },

        updateAudioClip: (id, patch) =>
            changed(get().audioClips.map((c) => (c.id === id ? { ...c, ...patch } : c))),

        removeAudioClip: (id) => {
            const before = get().audioClips;
            const clip = before.find((c) => c.id === id);
            if (!clip) return;
            changed(before.filter((c) => c.id !== id));
            peers().showToast?.({
                message: `Removed "${clip.name}"`,
                actionLabel: 'Undo',
                onAction: () => changed([...get().audioClips, clip]),
            });
        },

        getAudioData: () => (get().audioClips.length ? { audio: get().audioClips } : {}),

        loadAudioClips: (raw) => {
            halt();
            set({ audioClips: parseAudioClips(raw) }, false, 'audio/load');
        },
    };
};
