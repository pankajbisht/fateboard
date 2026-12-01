import { useSyncExternalStore } from 'react';
import { errorLogStorage, type ErrorLogEntry } from '@/lib/storage';

/**
 * Local error log (no remote service, owner 2026-12-01): uncaught errors, rejected promises and the app's
 * own `console.error('[area] …')` reports are kept in this browser (last 100), so a user can download the
 * log from Settings > App and storage and attach it to a bug report. Nothing leaves the device by itself.
 */
const MAX_ENTRIES = 100;
const MAX_TEXT = 2000;
const SAVE_DELAY_MS = 800;

let entries: ErrorLogEntry[] | null = null;
let installed = false;
let recording = false; // an error while recording (storage blocked) is never recorded again
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const load = () => (entries ??= errorLogStorage.load());
const clip = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s);

function describe(value: unknown): { message: string; stack?: string } {
    if (value instanceof Error) return { message: value.message || value.name, stack: value.stack };
    if (typeof value === 'string') return { message: value };
    try {
        return { message: JSON.stringify(value) ?? String(value) };
    } catch {
        return { message: String(value) };
    }
}

const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => errorLogStorage.save(load()), SAVE_DELAY_MS);
};

/** Adds one entry (or counts a repeat of the newest one). Never throws. */
export function recordError(kind: ErrorLogEntry['kind'], parts: readonly unknown[]): void {
    if (recording) return;
    recording = true;
    try {
        const first = parts.find((p) => p instanceof Error) ?? parts[0];
        const { message: head, stack } = describe(first);
        const rest = parts
            .filter((p) => p !== first)
            .map((p) => (p instanceof Error ? p.message : describe(p).message));
        const message = clip([head, ...rest].join(' '));
        const list = load();
        const last = list[list.length - 1];
        const at = new Date().toISOString();
        if (last && last.message === message && last.kind === kind) {
            last.count += 1;
            last.at = at;
        } else {
            list.push({
                at,
                kind,
                message,
                ...(stack ? { stack: clip(stack) } : {}),
                route: typeof location !== 'undefined' ? location.pathname : '',
                count: 1,
            });
            if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
        }
        scheduleSave();
        listeners.forEach((fn) => fn());
    } catch {
        /* never let the log itself break the app */
    } finally {
        recording = false;
    }
}

/** Starts recording (once). Keeps `console.error` working as before. */
export function installErrorLog(): void {
    if (installed || typeof window === 'undefined') return;
    installed = true;
    window.addEventListener('error', (event) =>
        recordError('error', [event.error ?? event.message]),
    );
    window.addEventListener('unhandledrejection', (event) =>
        recordError('rejection', [event.reason]),
    );
    const original = console.error.bind(console);
    console.error = (...args: unknown[]) => {
        original(...args);
        recordError('console', args);
    };
    window.addEventListener('pagehide', () => {
        if (saveTimer === undefined) return;
        clearTimeout(saveTimer);
        errorLogStorage.save(load());
    });
}

export const readErrorLog = (): readonly ErrorLogEntry[] => load();

export function clearErrorLog(): void {
    entries = [];
    clearTimeout(saveTimer);
    errorLogStorage.save(entries);
    listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

/** How many entries the log holds (re-renders when one is added). */
export const useErrorLogCount = () =>
    useSyncExternalStore(
        subscribe,
        () => load().length,
        () => 0,
    );

/** The log as a JSON file, with what is needed to reproduce: browser, page, build. */
export function downloadErrorLog(): void {
    const build =
        document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? 'unknown';
    const report = {
        app: 'fateboard',
        build: build.split('/').pop(),
        exportedAt: new Date().toISOString(),
        userAgent: navigator.userAgent,
        language: navigator.language,
        screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
        entries: load(),
    };
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `fateboard-error-log-${report.exportedAt.slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
