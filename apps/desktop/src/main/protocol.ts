import { readFile } from 'node:fs/promises';
import type { Session } from 'electron';
import { resolveRequest, responseHeaders } from './assets';
import { APP_SCHEME } from './policy';

/** Must run before app `ready`: makes app:// a secure, standard origin (fetch, workers, 'self' in CSP). */
export const APP_SCHEME_PRIVILEGES = {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
};

async function readIfFile(file: string): Promise<Buffer | null> {
    try {
        return await readFile(file);
    } catch {
        return null;
    }
}

/** Serves the copied web build (renderer/) on app://fateboard. Only files resolveRequest allows. */
export function registerAppProtocol(session: Session, root: string): void {
    session.protocol.handle(APP_SCHEME, async (request) => {
        const resolution = resolveRequest(root, request.url, request.method);
        if (!resolution.ok) return new Response(null, { status: resolution.status });
        for (const candidate of resolution.candidates) {
            const body = await readIfFile(candidate);
            if (!body) continue;
            const headers = responseHeaders(candidate, body);
            return new Response(request.method === 'HEAD' ? null : new Uint8Array(body), {
                status: 200,
                headers,
            });
        }
        return new Response(null, { status: 404 });
    });
}
