/**
 * Camera move (ROADMAP F4 8b, 2026-12-01): how the export's view moves over one page while it plays: a zoom in /
 * out or a pan, optionally with a hand-held shake. Only the export follows it; the board's zoom never changes.
 * Kept on the page (`cameraMove`, a canvas-level prop in CUSTOM_PROPS), so each page has its own.
 */
export const CAMERA_KINDS = [
    'none',
    'zoom-in',
    'zoom-out',
    'pan-left',
    'pan-right',
    'pan-up',
    'pan-down',
] as const;
export type CameraKind = (typeof CAMERA_KINDS)[number];

export interface CameraMove {
    kind: CameraKind;
    /** how far it moves, 0 … 1 (zoom: up to 2 ×; pan: up to the zoomed-in margin) */
    amount: number;
    /** hand-held shake, 0 … 1 */
    shake: number;
}

export const NO_CAMERA: CameraMove = { kind: 'none', amount: 0.3, shake: 0 };

const clamp01 = (v: unknown, d: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d;

export function normalizeCamera(raw: unknown): CameraMove {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CameraMove>;
    return {
        kind: CAMERA_KINDS.includes(r.kind as CameraKind) ? (r.kind as CameraKind) : 'none',
        amount: clamp01(r.amount, NO_CAMERA.amount),
        shake: clamp01(r.shake, 0),
    };
}

/** The view at `p` (0 … 1 through the page): zoom ≥ 1 and the view's centre as fractions of the frame. */
export function cameraAt(
    move: CameraMove | null | undefined,
    p: number,
    frame = 0,
): { zoom: number; x: number; y: number } {
    const m = move ?? NO_CAMERA;
    const t = Math.min(1, Math.max(0, p));
    const ease = t * t * (3 - 2 * t); // smoothstep
    const far = 1 + m.amount; // 1 … 2
    let zoom = 1;
    let x = 0.5;
    let y = 0.5;
    if (m.kind === 'zoom-in') zoom = 1 + (far - 1) * ease;
    else if (m.kind === 'zoom-out') zoom = far - (far - 1) * ease;
    else if (m.kind !== 'none') {
        // pans happen zoomed in, so there is picture to move across
        zoom = far;
        const room = 0.5 - 0.5 / far; // how far the centre may go from the middle
        const d = room * (2 * ease - 1);
        if (m.kind === 'pan-left') x = 0.5 - d;
        else if (m.kind === 'pan-right') x = 0.5 + d;
        else if (m.kind === 'pan-up') y = 0.5 - d;
        else y = 0.5 + d;
    }
    if (m.shake > 0) {
        // smooth pseudo-random wobble (two sines per axis), within the zoomed-in margin
        const a = m.shake * 0.012;
        x += a * (Math.sin(frame * 0.37) + 0.5 * Math.sin(frame * 1.13));
        y += a * (Math.sin(frame * 0.29 + 1.7) + 0.5 * Math.sin(frame * 0.91));
        zoom = Math.max(zoom, 1 + m.shake * 0.05);
    }
    // keep the view inside the frame
    const half = 0.5 / zoom;
    x = Math.min(1 - half, Math.max(half, x));
    y = Math.min(1 - half, Math.max(half, y));
    return { zoom, x, y };
}
