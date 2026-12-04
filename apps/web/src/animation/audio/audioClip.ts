/**
 * Audio track (ROADMAP F4 8a, 2026-12-01): sound clips on a page's timeline (music, effects, voice). A clip keeps
 * its sound as a `data:` URL, saved with the page's animation (the owner: clips live in the project with their
 * page, size-capped); in a `.fateboard` zip it becomes a file under `assets/`. Times are ms on the timeline.
 */
export interface AudioClip {
    id: string;
    name: string;
    /** `data:audio/…;base64,…` */
    src: string;
    /** where it starts on the timeline */
    start: number;
    /** where it starts in the sound (trim) */
    offset: number;
    /** how much of the sound plays */
    duration: number;
    /** 0 … 1.5 */
    volume: number;
    muted: boolean;
}

/** One sound file at most; all clips of a page at most (the project autosaves them). */
export const MAX_CLIP_BYTES = 15 * 1024 * 1024;
export const MAX_PAGE_AUDIO_BYTES = 40 * 1024 * 1024;

const num = (v: unknown, lo: number, hi: number, d: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

/** Stored clips, checked; unreadable entries are dropped. */
export function parseAudioClips(raw: unknown): AudioClip[] {
    if (!Array.isArray(raw)) return [];
    const out: AudioClip[] = [];
    for (const r of raw as Partial<AudioClip>[]) {
        if (
            !r ||
            typeof r !== 'object' ||
            typeof r.src !== 'string' ||
            !r.src.startsWith('data:audio/')
        )
            continue;
        out.push({
            id: typeof r.id === 'string' ? r.id : `audio-${out.length}`,
            name: typeof r.name === 'string' ? r.name.slice(0, 120) : 'Sound',
            src: r.src,
            start: num(r.start, 0, 3_600_000, 0),
            offset: num(r.offset, 0, 3_600_000, 0),
            duration: num(r.duration, 1, 3_600_000, 1000),
            volume: num(r.volume, 0, 1.5, 1),
            muted: r.muted === true,
        });
    }
    return out;
}

/** The bytes of a base64 `data:` URL. */
export function dataUrlBytes(url: string): Uint8Array {
    const comma = url.indexOf(',');
    const bin = atob(url.slice(comma + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

/** Approximate size of a `data:` URL's bytes (base64: 3 bytes per 4 characters). */
export const dataUrlSize = (url: string) =>
    Math.floor(((url.length - url.indexOf(',') - 1) * 3) / 4);

export const newAudioId = () =>
    `audio-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The clip's [start, end) on the timeline. */
export const clipSpan = (c: AudioClip): [number, number] => [c.start, c.start + c.duration];
