import type { SyncKeyValue } from './types';

/** The local error log (`lib/errorLog`): this browser only, never sent anywhere. */
export const ERROR_LOG_KEY = 'fateboard-error-log';

export interface ErrorLogEntry {
    /** ISO time of the last occurrence */
    at: string;
    kind: 'error' | 'rejection' | 'console';
    message: string;
    stack?: string;
    /** the page path it happened on */
    route: string;
    /** how many times in a row it happened */
    count: number;
}

const isEntry = (e: unknown): e is ErrorLogEntry => {
    const x = e as Partial<ErrorLogEntry> | null;
    return (
        !!x &&
        typeof x.at === 'string' &&
        typeof x.message === 'string' &&
        typeof x.route === 'string' &&
        typeof x.count === 'number' &&
        (x.kind === 'error' || x.kind === 'rejection' || x.kind === 'console')
    );
};

/** `store` is called on each use, so tests can swap the browser storage underneath. Never throws. */
export function createErrorLogStorage(store: () => SyncKeyValue) {
    return {
        load: (): ErrorLogEntry[] => {
            const raw = store().get(ERROR_LOG_KEY);
            return Array.isArray(raw) ? raw.filter(isEntry) : [];
        },
        save: (entries: readonly ErrorLogEntry[]): boolean => store().set(ERROR_LOG_KEY, entries),
    };
}

export type ErrorLogStorage = ReturnType<typeof createErrorLogStorage>;
