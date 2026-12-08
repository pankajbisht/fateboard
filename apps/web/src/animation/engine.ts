import type { Canvas, FabricObject } from 'fabric';
import { ambientKeyframes } from './ambientPresets';
import { EASINGS } from './curves';
import { PRESETS, type PresetId } from './presets';
import { sampleTrack, unmirrored, usedProps } from './sampling';
import type {
    AnimationData,
    EasingName,
    FullProps,
    Keyframe,
    PropValues,
    Track,
    Tracks,
} from './types';

/*
 * The keyframe engine. Types live in `./types`, easing curves and colours in `./curves`, sampling (smooth
 * tangents, cycles, the stepped view) in `./sampling`; they are re-exported here so callers keep one import.
 */
export * from './types';
export * from './curves';
export { sampleTrack, steppedTracks, usedProps, viewTracks } from './sampling';

/* ══════════════════════════════ Helpers ══════════════════════════════ */

export const MIN_DURATION = 500;
export const MAX_DURATION = 10 * 60 * 1000;

export const uid = () => Math.random().toString(36).slice(2, 10);

type AnimObject = FabricObject & {
    animId?: string;
    name?: string;
    text?: string;
    __animRest?: Record<string, unknown>;
};

/** A new page / board has no animation: same defaults as the animation slice. */
export const emptyAnimation = (): AnimationData => ({
    version: 2,
    duration: 5000,
    fps: 30,
    workIn: 0,
    workOut: null,
    tracks: {},
});

/** Stable id linking tracks to canvas objects. Add 'animId' to your toObject() include list. */
export function ensureAnimId(obj: FabricObject): string {
    const o = obj as AnimObject;
    if (!o.animId) o.animId = uid();
    return o.animId;
}
export const getAnimId = (obj: FabricObject): string | undefined => (obj as AnimObject).animId;
export const isTextObject = (obj: FabricObject) => typeof (obj as AnimObject).text === 'string';

export function labelOf(obj: FabricObject): string {
    const o = obj as AnimObject;
    if (typeof o.text === 'string' && o.text.trim()) return o.text.trim().slice(0, 18);
    if (o.name) return o.name;
    const type = o.type ?? 'object';
    return type.charAt(0).toUpperCase() + type.slice(1);
}

export function readProps(obj: FabricObject): FullProps {
    const out: FullProps = {
        left: obj.left ?? 0,
        top: obj.top ?? 0,
        scaleX: obj.scaleX ?? 1,
        scaleY: obj.scaleY ?? 1,
        angle: obj.angle ?? 0,
        skewX: obj.skewX ?? 0,
        skewY: obj.skewY ?? 0,
        opacity: obj.opacity ?? 1,
    };
    if (typeof obj.fill === 'string') out.fill = obj.fill;
    if (typeof obj.stroke === 'string') out.stroke = obj.stroke;
    return out;
}

export const sortKeyframes = (k: Keyframe[]) => [...k].sort((a, b) => a.time - b.time);

/** Merge keyframes; same-time (±1 ms) keyframes merge prop-by-prop. */
export function mergeKeyframes(existing: Keyframe[], incoming: Keyframe[]): Keyframe[] {
    const out = existing.map((k) => ({ ...k, props: { ...k.props } }));
    for (const n of incoming) {
        const hit = out.find((k) => Math.abs(k.time - n.time) < 1);
        if (hit) {
            hit.props = { ...hit.props, ...n.props };
            hit.easing = n.easing;
            hit.bezier = n.bezier;
        } else {
            out.push({ ...n, props: { ...n.props } });
        }
    }
    return sortKeyframes(out);
}

export function contentEnd(tracks: Tracks): number {
    let end = 0;
    for (const t of Object.values(tracks)) for (const k of t.keyframes) end = Math.max(end, k.time);
    return end;
}

/**
 * Rest values of the props a track animates (+ the full text when it reveals text). Kept on an
 * object that is shown animated (runtime only, never serialized): `serializeCanvas` writes these
 * instead of the live values, so autosave, pages, undo and files never store a mid-animation
 * state (BUG-011). Props the track does not animate are always saved live.
 */
function restOfAnimated(track: Track): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const prop of usedProps(track)) {
        if (prop === 'reveal') {
            if (track.fullText !== undefined) out.text = track.fullText;
        } else if (track.rest[prop as keyof FullProps] !== undefined) {
            out[prop] = track.rest[prop as keyof FullProps];
        }
    }
    return out;
}

/** True while the object is shown with animated values (see `restOfAnimated`). */
export const isShownAnimated = (obj: FabricObject) => !!(obj as AnimObject).__animRest;

function setRestState(obj: FabricObject, track: Track) {
    delete (obj as AnimObject).__animRest;
    obj.set(track.rest as Partial<FabricObject>);
    if (track.fullText !== undefined && (obj as AnimObject).text !== track.fullText)
        obj.set('text' as keyof FabricObject, track.fullText as never);
}

/** Writes the state at time `t` onto the canvas objects. Does not render. */
export function applyTracksAt(canvas: Canvas, tracks: Tracks, t: number, updateCoords = true) {
    const byId = new Map<string, FabricObject>();
    for (const o of canvas.getObjects()) {
        const id = getAnimId(o);
        if (id) byId.set(id, o);
    }
    for (const track of Object.values(tracks)) {
        const obj = byId.get(track.objectId);
        if (!obj) continue;
        if (track.muted) {
            setRestState(obj, track);
        } else if (track.keyframes.length) {
            (obj as AnimObject).__animRest = restOfAnimated(track);
            const { reveal, ...rest } = unmirrored(sampleTrack(track, t));
            obj.set(rest as Partial<FabricObject>);
            if (reveal !== undefined && track.fullText !== undefined) {
                const n = Math.round(Math.max(0, Math.min(1, reveal)) * track.fullText.length);
                const txt = track.fullText.slice(0, n);
                if ((obj as AnimObject).text !== txt)
                    obj.set('text' as keyof FabricObject, txt as never);
            }
        } else continue;
        if (updateCoords) obj.setCoords();
    }
}

export function restoreObject(canvas: Canvas, track: Track) {
    const obj = canvas.getObjects().find((o) => getAnimId(o) === track.objectId);
    if (!obj) return;
    setRestState(obj, track);
    obj.setCoords();
}

/* ══════════════════════════════ Presets ══════════════════════════════ */

export { PRESETS } from './presets';
export type { PresetGroup, PresetId, PresetMeta } from './presets';

const originFactor = (v: unknown) =>
    v === 'center' ? 0.5 : v === 'right' || v === 'bottom' ? 1 : typeof v === 'number' ? v : 0;

/** left/top that keep the object's visual CENTER fixed for a given scale + angle (any origin). */
function centerLocked(obj: FabricObject, rest: FullProps, sx: number, sy: number, angle: number) {
    const ox = originFactor(obj.originX);
    const oy = originFactor(obj.originY);
    const w = obj.width ?? 0;
    const h = obj.height ?? 0;
    const offset = (scaleX: number, scaleY: number, deg: number) => {
        const r = (deg * Math.PI) / 180;
        const x = (0.5 - ox) * w * scaleX;
        const y = (0.5 - oy) * h * scaleY;
        return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) };
    };
    const a = offset(rest.scaleX, rest.scaleY, rest.angle);
    const b = offset(sx, sy, angle);
    return { left: rest.left + a.x - b.x, top: rest.top + a.y - b.y };
}

const kf = (time: number, props: PropValues, easing: EasingName): Keyframe => ({
    id: uid(),
    time: Math.round(time),
    props,
    easing,
});

const SLIDE = 240;

function cycle(
    id: PresetId,
    obj: FabricObject,
    rest: FullProps,
    start: number,
    dur: number,
): Keyframe[] {
    const end = start + dur;
    const op = rest.opacity;
    /** scale factors + angle, centre-locked */
    const xf = (fx: number, fy = fx, angle = rest.angle): PropValues => ({
        scaleX: rest.scaleX * fx,
        scaleY: rest.scaleY * fy,
        angle,
        ...centerLocked(obj, rest, rest.scaleX * fx, rest.scaleY * fy, angle),
    });
    const at = (f: number) => start + dur * f;

    switch (id) {
        case 'fadeIn':
            return [kf(start, { opacity: 0 }, 'easeOutQuad'), kf(end, { opacity: op }, 'linear')];
        case 'slideInLeft':
            return [
                kf(start, { left: rest.left - SLIDE, opacity: 0 }, 'easeOutCubic'),
                kf(end, { left: rest.left, opacity: op }, 'linear'),
            ];
        case 'slideInRight':
            return [
                kf(start, { left: rest.left + SLIDE, opacity: 0 }, 'easeOutCubic'),
                kf(end, { left: rest.left, opacity: op }, 'linear'),
            ];
        case 'slideInUp':
            return [
                kf(start, { top: rest.top + SLIDE, opacity: 0 }, 'easeOutCubic'),
                kf(end, { top: rest.top, opacity: op }, 'linear'),
            ];
        case 'slideInDown':
            return [
                kf(start, { top: rest.top - SLIDE, opacity: 0 }, 'easeOutCubic'),
                kf(end, { top: rest.top, opacity: op }, 'linear'),
            ];
        case 'zoomIn':
            return [
                kf(start, { ...xf(0.3), opacity: 0 }, 'easeOutCubic'),
                kf(end, { ...xf(1), opacity: op }, 'linear'),
            ];
        case 'popIn':
            return [
                kf(start, { ...xf(0), opacity: 0 }, 'easeOutBack'),
                kf(end, { ...xf(1), opacity: op }, 'linear'),
            ];
        case 'rotateIn':
            return [
                kf(start, { ...xf(0.6, 0.6, rest.angle - 120), opacity: 0 }, 'easeOutCubic'),
                kf(end, { ...xf(1), opacity: op }, 'linear'),
            ];
        case 'flipInX':
            return [
                kf(start, { ...xf(1, 0), opacity: 0 }, 'easeOutBack'),
                kf(end, { ...xf(1), opacity: op }, 'linear'),
            ];
        case 'typewriter':
            return [kf(start, { reveal: 0 }, 'linear'), kf(end, { reveal: 1 }, 'linear')];

        case 'pulse':
            return [
                kf(start, xf(1), 'easeInOutQuad'),
                kf(at(0.5), xf(1.15), 'easeInOutQuad'),
                kf(end, xf(1), 'linear'),
            ];
        case 'shake': {
            const offs = [0, -14, 14, -10, 10, -5, 0];
            return offs.map((dx, i) =>
                kf(at(i / (offs.length - 1)), { left: rest.left + dx }, 'linear'),
            );
        }
        case 'spin': {
            const N = 24;
            return Array.from({ length: N + 1 }, (_, i) => {
                const f = i / N;
                const angle = rest.angle + 360 * EASINGS.easeInOutCubic(f);
                return kf(
                    at(f),
                    { angle, ...centerLocked(obj, rest, rest.scaleX, rest.scaleY, angle) },
                    'linear',
                );
            });
        }
        case 'bounce':
            return [
                kf(start, { top: rest.top }, 'easeOutQuad'),
                kf(at(0.3), { top: rest.top - 60 }, 'easeInQuad'),
                kf(at(0.55), { top: rest.top }, 'easeOutQuad'),
                kf(at(0.75), { top: rest.top - 24 }, 'easeInQuad'),
                kf(end, { top: rest.top }, 'linear'),
            ];
        case 'swing': {
            const angles = [0, 15, -10, 6, -3, 0];
            return angles.map((d, i) =>
                kf(
                    at(i / (angles.length - 1)),
                    xf(1, 1, rest.angle + d),
                    i === angles.length - 1 ? 'linear' : 'easeInOutQuad',
                ),
            );
        }
        case 'rubberBand': {
            const steps: [number, number, number][] = [
                [0, 1, 1],
                [0.3, 1.25, 0.75],
                [0.4, 0.75, 1.25],
                [0.5, 1.15, 0.85],
                [0.65, 0.95, 1.05],
                [1, 1, 1],
            ];
            return steps.map(([f, sx, sy]) => kf(at(f), xf(sx, sy), 'easeInOutQuad'));
        }
        case 'heartbeat': {
            const steps: [number, number][] = [
                [0, 1],
                [0.14, 1.2],
                [0.28, 1],
                [0.42, 1.2],
                [1, 1],
            ];
            return steps.map(([f, s]) => kf(at(f), xf(s), 'easeOutQuad'));
        }
        case 'windSway':
        case 'drift':
            return ambientKeyframes(id, obj, rest, start, dur, kf);
        case 'float': {
            const N = 16;
            return Array.from({ length: N + 1 }, (_, i) =>
                kf(at(i / N), { top: rest.top + Math.sin((i / N) * Math.PI * 2) * 12 }, 'linear'),
            );
        }

        case 'fadeOut':
            return [kf(start, { opacity: op }, 'easeInQuad'), kf(end, { opacity: 0 }, 'linear')];
        case 'slideOutLeft':
            return [
                kf(start, { left: rest.left, opacity: op }, 'easeInCubic'),
                kf(end, { left: rest.left - SLIDE, opacity: 0 }, 'linear'),
            ];
        case 'slideOutRight':
            return [
                kf(start, { left: rest.left, opacity: op }, 'easeInCubic'),
                kf(end, { left: rest.left + SLIDE, opacity: 0 }, 'linear'),
            ];
        case 'slideOutUp':
            return [
                kf(start, { top: rest.top, opacity: op }, 'easeInCubic'),
                kf(end, { top: rest.top - SLIDE, opacity: 0 }, 'linear'),
            ];
        case 'slideOutDown':
            return [
                kf(start, { top: rest.top, opacity: op }, 'easeInCubic'),
                kf(end, { top: rest.top + SLIDE, opacity: 0 }, 'linear'),
            ];
        case 'zoomOut':
            return [
                kf(start, { ...xf(1), opacity: op }, 'easeInCubic'),
                kf(end, { ...xf(0.3), opacity: 0 }, 'linear'),
            ];
        case 'rotateOut':
            return [
                kf(start, { ...xf(1), opacity: op }, 'easeInCubic'),
                kf(end, { ...xf(0.6, 0.6, rest.angle + 120), opacity: 0 }, 'linear'),
            ];
        case 'flipOutX':
            return [
                kf(start, { ...xf(1), opacity: op }, 'easeInCubic'),
                kf(end, { ...xf(1, 0), opacity: 0 }, 'linear'),
            ];
    }
}

/** Builds the keyframes for a preset. `repeat` loops emphasis presets back-to-back. */
export function buildPreset(
    id: PresetId,
    obj: FabricObject,
    rest: FullProps,
    start: number,
    dur: number,
    repeat = 1,
): Keyframe[] {
    const out: Keyframe[] = [];
    const meta = PRESETS.find((p) => p.id === id);
    const n = meta?.repeatable ? Math.max(1, Math.min(20, Math.round(repeat))) : 1;
    for (let r = 0; r < n; r++) out.push(...cycle(id, obj, rest, start + r * dur, dur));
    // repeated cycles share boundary keyframes; merge them
    return mergeKeyframes([], out);
}
