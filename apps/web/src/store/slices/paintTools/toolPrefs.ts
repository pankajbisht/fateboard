import { uiPrefsStorage } from '@/lib/storage';
import { resolveStamp, type StampParams } from '@/lib/brushes/stamp/stampParams';
import { DEFAULT_SPRAY_STYLE, sanitizeSprayStyle, type SprayStyle } from '../../sprayStyle';
import {
    DEFAULT_BUCKET_STYLE,
    DEFAULT_GEOMETRY_STYLE,
    DEFAULT_LASSO_STYLE,
    sanitizeBucketStyle,
    sanitizeGeometryStyle,
    sanitizeLassoStyle,
    type BucketStyle,
    type GeometryStyle,
    type LassoStyle,
} from './paintToolStyles';

/**
 * Paint tool settings that survive a reload (BUG-222, 2026-12-01): the Brush settings overrides per stamp brush and
 * the Spray, Paint bucket, Lasso and Geometry options, per browser (`uiPrefsStorage` section `paintTools`).
 * Everything read back goes through the slice's own sanitizers.
 */
const SECTION = 'paintTools';
const SAVE_DELAY_MS = 400;

export interface ToolPrefs {
    bucketStyle: BucketStyle;
    lassoStyle: LassoStyle;
    geometryStyle: GeometryStyle;
    sprayStyle: SprayStyle;
    stampOverrides: Record<string, Partial<StampParams>>;
}

const obj = (v: unknown): Record<string, unknown> =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** A stored override list, keeping only valid values of the keys that were set. */
function cleanOverrides(raw: unknown): Record<string, Partial<StampParams>> {
    const out: Record<string, Partial<StampParams>> = {};
    for (const [id, patch] of Object.entries(obj(raw)).slice(0, 300)) {
        if (id.length > 80) continue;
        const p = obj(patch);
        const valid = resolveStamp(p as Partial<StampParams>);
        out[id] = Object.fromEntries(
            Object.keys(p)
                .filter((k) => k in valid)
                .map((k) => [k, valid[k as keyof StampParams]]),
        ) as Partial<StampParams>;
    }
    return out;
}

/** The saved settings, sanitised; defaults where nothing (valid) was saved. */
export function loadToolPrefs(): ToolPrefs {
    const saved = obj(uiPrefsStorage.load(SECTION));
    return {
        bucketStyle: sanitizeBucketStyle(DEFAULT_BUCKET_STYLE, obj(saved.bucketStyle)),
        lassoStyle: sanitizeLassoStyle(DEFAULT_LASSO_STYLE, obj(saved.lassoStyle)),
        geometryStyle: sanitizeGeometryStyle(DEFAULT_GEOMETRY_STYLE, obj(saved.geometryStyle)),
        sprayStyle: sanitizeSprayStyle(DEFAULT_SPRAY_STYLE, obj(saved.sprayStyle)),
        stampOverrides: cleanOverrides(saved.stampOverrides),
    };
}

type Store = { subscribe?: (fn: (next: ToolPrefs, prev: ToolPrefs) => void) => unknown };
const KEYS: (keyof ToolPrefs)[] = [
    'bucketStyle',
    'lassoStyle',
    'geometryStyle',
    'sprayStyle',
    'stampOverrides',
];

/** Saves the settings shortly after any of them changes. */
export function watchToolPrefs(store: Store | undefined): void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    store?.subscribe?.((next, prev) => {
        if (!KEYS.some((k) => next[k] !== prev[k])) return;
        clearTimeout(timer);
        timer = setTimeout(
            () =>
                uiPrefsStorage.save(
                    SECTION,
                    Object.fromEntries(KEYS.map((k) => [k, next[k]])) as unknown as ToolPrefs,
                ),
            SAVE_DELAY_MS,
        );
    });
}
