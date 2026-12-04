/**
 * Installable, offline editor (docs/PLATFORMS.md Phase 1): registers `public/sw.js` on editor routes and
 * reports a waiting update, which the page applies when the user asks (the update toast's Reload).
 * Off in dev, in E2E builds and outside https / localhost (the desktop app's `app://` has its own files).
 */
const UPDATE_CHECK_MS = 60 * 60 * 1000;

let started = false;

export const serviceWorkerAllowed = () =>
    import.meta.env.PROD &&
    import.meta.env.MODE !== 'e2e' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost');

/**
 * Registers the service worker once. `onUpdate(apply)` is called when a new version is ready; `apply()`
 * switches to it and reloads the page (the autosave flushes on `pagehide`). Never throws.
 */
export function registerServiceWorker(onUpdate: (apply: () => void) => void): void {
    if (started || !serviceWorkerAllowed()) return;
    started = true;

    let reloading = false;
    let applying = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        // also fires when the very first worker takes control: reload only when the user asked
        if (!applying || reloading) return;
        reloading = true;
        location.reload();
    });
    const ready = (worker: ServiceWorker) =>
        onUpdate(() => {
            applying = true;
            worker.postMessage('SKIP_WAITING');
        });

    void navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
            if (registration.waiting && navigator.serviceWorker.controller) {
                ready(registration.waiting);
            }
            registration.addEventListener('updatefound', () => {
                const worker = registration.installing;
                worker?.addEventListener('statechange', () => {
                    // `controller` set: an update, not the first install
                    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                        ready(worker);
                    }
                });
            });
            setInterval(() => void registration.update().catch(() => undefined), UPDATE_CHECK_MS);
        })
        .catch((error: unknown) => console.error('[pwa] service worker not registered:', error));
}
