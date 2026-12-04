/**
 * Stylus pressure and coalesced samples for brushes (BUG-234).
 *
 * The editor canvas keeps Fabric's mouse + touch listeners (`enablePointerEvents` false) because the touch
 * gesture layer forwards TouchEvents to Fabric. A MouseEvent or TouchEvent has no `pointerType` / `pressure`,
 * so brushes reading those always saw a mouse. Pointer events fire before the matching mouse / touch event:
 * a capture listener records the latest one, and brushes look it up here.
 */

/**
 * `tilt`: 0 = the pen upright … 1 = lying flat; `angle`: the pen's turn on the page in degrees (barrel rotation when
 * the pen reports it, else the direction it leans), null for a mouse / finger or an upright pen (2026-12-01).
 */
export type PenSample = { pen: boolean; pressure: number; tilt: number; angle: number | null };

const MOUSE: PenSample = { pen: false, pressure: 1, tilt: 0, angle: null };
type Orientation = {
    altitudeAngle?: number;
    azimuthAngle?: number;
    tiltX?: number;
    tiltY?: number;
    twist?: number;
};
const deg = (rad: number) => ((((rad * 180) / Math.PI) % 360) + 360) % 360;
/** Tilt and turn of a pen event (PointerEvent or a stylus Touch). */
function orientation(e: Orientation): Pick<PenSample, 'tilt' | 'angle'> {
    let tilt = 0;
    if (typeof e.altitudeAngle === 'number') tilt = 1 - e.altitudeAngle / (Math.PI / 2);
    else if (typeof e.tiltX === 'number' || typeof e.tiltY === 'number')
        tilt = Math.min(1, Math.max(Math.abs(e.tiltX ?? 0), Math.abs(e.tiltY ?? 0)) / 90);
    tilt = Math.min(1, Math.max(0, tilt));
    let angle: number | null = null;
    if (typeof e.twist === 'number' && e.twist > 0) angle = e.twist;
    else if (tilt > 0.05 && typeof e.azimuthAngle === 'number') angle = deg(e.azimuthAngle);
    else if (tilt > 0.05) angle = deg(Math.atan2(e.tiltY ?? 0, e.tiltX ?? 0));
    return { tilt: Math.round(tilt * 100) / 100, angle: angle === null ? null : Math.round(angle) };
}
/** A recorded pointer event older than this (ms) does not belong to the event being handled. */
const MAX_AGE_MS = 40;

type Tracker = { last: PointerEvent | null };
type TouchLike = { touchType?: string; force?: number } & Orientation;
type PointerCanvas = {
    upperCanvasEl?: HTMLElement;
    /** Fabric's scene-point maths (patched by lib/canvas/deepZoom for the zoom window). */
    _getPointerImpl?: (e: Event, fromViewport?: boolean) => { x: number; y: number };
};

const trackers = new WeakMap<object, Tracker>();

const fromPointer = (e: { pointerType?: string; pressure?: number } & Orientation): PenSample =>
    e.pointerType === 'pen' && (e.pressure ?? 0) > 0
        ? { pen: true, pressure: Math.min(1, e.pressure as number), ...orientation(e) }
        : MOUSE;

/** iPad: the TouchEvent itself says stylus and how hard. */
function stylusTouch(e: unknown): TouchLike | null {
    const t = e as { changedTouches?: ArrayLike<TouchLike>; touches?: ArrayLike<TouchLike> } | null;
    for (const list of [t?.changedTouches, t?.touches]) {
        for (const touch of Array.from(list ?? [])) if (touch.touchType === 'stylus') return touch;
    }
    return null;
}

/** Record pointer events for `el` (Fabric's upper canvas). Returns the detach function. */
export function attachPenInput(el: HTMLElement): () => void {
    const tracker: Tracker = { last: null };
    trackers.set(el, tracker);
    const doc = el.ownerDocument;
    const record = (e: PointerEvent) => {
        if (e.isPrimary) tracker.last = e;
    };
    // the document, not the canvas: a stroke keeps going when the pointer leaves the canvas
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    doc.addEventListener('pointerdown', record, opts);
    doc.addEventListener('pointermove', record, opts);
    return () => {
        doc.removeEventListener('pointerdown', record, opts);
        doc.removeEventListener('pointermove', record, opts);
        if (trackers.get(el) === tracker) trackers.delete(el);
    };
}

/** The recorded pointer event behind `e` (the MouseEvent / TouchEvent Fabric is handling), if any. */
function pointerBehind(el: object | undefined, e: unknown): PointerEvent | null {
    const last = el ? (trackers.get(el)?.last ?? null) : null;
    const ts = (e as { timeStamp?: number } | null)?.timeStamp;
    if (!last || typeof ts !== 'number') return null;
    return Math.abs(ts - last.timeStamp) <= MAX_AGE_MS ? last : null;
}

/** Is `e` from a stylus, and how hard is it pressed? A mouse or a finger is 1. */
export function penSample(el: object | undefined, e: unknown): PenSample {
    const direct = e as { pointerType?: unknown } | null;
    if (direct && typeof direct.pointerType === 'string')
        return fromPointer(direct as PointerEvent);
    const touch = stylusTouch(e);
    if (touch)
        return {
            pen: true,
            pressure: (touch.force ?? 0) > 0 ? Math.min(1, touch.force!) : 1,
            ...orientation(touch),
        };
    const behind = pointerBehind(el, e);
    return behind ? fromPointer(behind) : MOUSE;
}

/**
 * Scene points of the samples the browser merged into this move (a fast pen sends 120-240 Hz, Fabric sees
 * one move per frame). The last coalesced sample is the event itself, which Fabric already passed as
 * `pointer`, so it is left out. Empty when there is nothing extra.
 */
export function coalescedScenePoints(
    canvas: object,
    e: unknown,
): Array<{ x: number; y: number; pressure: number }> {
    const c = canvas as PointerCanvas;
    const own = e as Partial<PointerEvent> | null;
    const src =
        typeof own?.getCoalescedEvents === 'function'
            ? (own as PointerEvent)
            : pointerBehind(c.upperCanvasEl, e);
    if (!src || typeof src.getCoalescedEvents !== 'function' || !c._getPointerImpl) return [];
    return src
        .getCoalescedEvents()
        .slice(0, -1)
        .map((sample) => {
            const p = c._getPointerImpl!(sample);
            return { x: p.x, y: p.y, pressure: fromPointer(sample).pressure };
        });
}
