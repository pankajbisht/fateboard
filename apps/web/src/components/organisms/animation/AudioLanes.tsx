import { memo, useEffect, useRef, useState, type PointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '@store';
import type { AudioClip } from '@/animation/audio/audioClip';
import { Icon } from '../../atoms/Icon';
import { IconButton } from '../../atoms/IconButton';
import { Slider } from '../../atoms/Slider';
import { LABEL_W, LANE_X } from './animation.logic';

/** Waveform bars of a clip (peaks from the decoded sound), drawn once per size. */
const Waveform = memo(function Waveform({ clip, width }: { clip: AudioClip; width: number }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        let live = true;
        const w = Math.max(1, Math.min(4000, Math.round(width)));
        void import('@/animation/audio/audioEngine')
            .then((m) => m.soundPeaks(clip, Math.ceil(w / 2)))
            .then((peaks) => {
                const el = ref.current;
                const ctx = el?.getContext('2d');
                if (!live || !el || !ctx) return;
                el.width = w;
                el.height = 24;
                ctx.clearRect(0, 0, w, 24);
                ctx.fillStyle = getComputedStyle(el).color;
                peaks.forEach((p, i) => {
                    const h = Math.max(1, p * 22);
                    ctx.fillRect(i * 2, 12 - h / 2, 1.5, h);
                });
            });
        return () => {
            live = false;
        };
    }, [clip, width]);
    return <canvas ref={ref} aria-hidden className="h-6 w-full text-primary-ink" />;
});

/** One clip: name, mute, volume and remove on the left; its bar (drag to move in time) on the lane. */
function AudioRow({ clip, pps }: { clip: AudioClip; pps: number }) {
    const update = useStore((s) => s.updateAudioClip);
    const remove = useStore((s) => s.removeAudioClip);
    const drag = useRef<{ x: number; start: number } | null>(null);
    const [preview, setPreview] = useState<number | null>(null);
    const start = preview ?? clip.start;
    const width = (clip.duration / 1000) * pps;

    const onDown = (e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, start: clip.start };
    };
    const onMove = (e: PointerEvent<HTMLDivElement>) => {
        if (!drag.current) return;
        setPreview(Math.max(0, drag.current.start + ((e.clientX - drag.current.x) / pps) * 1000));
    };
    const onUp = () => {
        if (drag.current && preview !== null) update(clip.id, { start: Math.round(preview) });
        drag.current = null;
        setPreview(null);
    };

    return (
        <div className="relative flex h-9 border-b an-bd-soft" data-audio-clip={clip.id}>
            <div
                className="sticky left-0 z-30 flex shrink-0 items-center gap-0.5 bg-surface px-1"
                style={{ width: LABEL_W }}
            >
                <IconButton
                    size="sm"
                    aria-label={clip.muted ? `Unmute ${clip.name}` : `Mute ${clip.name}`}
                    active={clip.muted}
                    icon={<Icon name={clip.muted ? 'volume-off' : 'volume'} />}
                    onClick={() => update(clip.id, { muted: !clip.muted })}
                />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-ink" title={clip.name}>
                        {clip.name}
                    </p>
                    <Slider
                        min={0}
                        max={150}
                        value={Math.round(clip.volume * 100)}
                        onChange={(v: number) => update(clip.id, { volume: v / 100 })}
                        aria-label={`Volume of ${clip.name}`}
                        className="w-full"
                    />
                </div>
                <IconButton
                    size="sm"
                    tone="danger"
                    aria-label={`Remove ${clip.name}`}
                    icon={<Icon name="trash-can" />}
                    onClick={() => remove(clip.id)}
                />
            </div>
            <div
                role="slider"
                tabIndex={0}
                aria-label={`${clip.name}: start time`}
                aria-valuemin={0}
                aria-valuenow={Math.round(start)}
                aria-valuetext={`${(start / 1000).toFixed(2)} s`}
                title="Drag to move the sound in time"
                className="absolute top-1 h-7 cursor-grab touch-none overflow-hidden rounded-sm border border-primary-500 bg-primary-500/10 active:cursor-grabbing"
                style={{ left: LANE_X + (start / 1000) * pps, width: Math.max(4, width) }}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onKeyDown={(e) => {
                    const step = e.shiftKey ? 1000 : 100;
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                        e.preventDefault();
                        e.stopPropagation();
                        const d = e.key === 'ArrowLeft' ? -step : step;
                        update(clip.id, { start: Math.max(0, clip.start + d) });
                    }
                }}
            >
                <Waveform clip={clip} width={width} />
            </div>
        </div>
    );
}

/**
 * The audio track under the keyframe rows (ROADMAP F4 8a, 2026-12-01): one row per sound, plus Add sound and
 * Record. Sounds play with the timeline and are mixed into MP4 / WebM exports.
 */
export function AudioLanes({ pps }: { pps: number }) {
    const s = useStore(
        useShallow((st) => ({
            clips: st.audioClips,
            recording: st.audioRecording,
            addFile: st.addAudioFile,
            startRec: st.startAudioRecording,
            stopRec: st.stopAudioRecording,
        })),
    );
    const input = useRef<HTMLInputElement>(null);

    return (
        <div aria-label="Audio track" role="group">
            {s.clips.map((c) => (
                <AudioRow key={c.id} clip={c} pps={pps} />
            ))}
            <div className="flex h-8 items-center border-b an-bd-soft">
                <div
                    className="sticky left-0 z-30 flex shrink-0 items-center gap-1 bg-surface px-1"
                    style={{ width: LABEL_W }}
                >
                    <IconButton
                        size="sm"
                        aria-label="Add sound"
                        title="Add a sound file (music, effects, voice) at the playhead"
                        icon={<Icon name="upload" />}
                        onClick={() => input.current?.click()}
                    />
                    <IconButton
                        size="sm"
                        aria-label={s.recording ? 'Stop recording' : 'Record sound'}
                        title={
                            s.recording
                                ? 'Stop: the recording goes on the timeline'
                                : 'Record from the microphone at the playhead'
                        }
                        active={s.recording}
                        tone={s.recording ? 'danger' : 'default'}
                        icon={<Icon name={s.recording ? 'stop' : 'mic'} />}
                        onClick={() => (s.recording ? s.stopRec() : void s.startRec())}
                    />
                    <span className="truncate text-[11px] text-ink-muted">
                        {s.recording ? 'Recording…' : 'Sound'}
                    </span>
                    <input
                        ref={input}
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        aria-hidden
                        tabIndex={-1}
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void s.addFile(file);
                            e.target.value = '';
                        }}
                    />
                </div>
            </div>
        </div>
    );
}
