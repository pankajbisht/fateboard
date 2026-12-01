import { useSyncExternalStore } from 'react';

/**
 * "Install app" (Chromium's `beforeinstallprompt`): the event is kept so a button can show the browser's
 * install dialog later. Safari / Firefox have no such event: they install from the browser menu (Share >
 * Add to Home Screen), so the button stays hidden there.
 */
interface InstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
let watching = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/** Starts listening (once, early: the event fires soon after load). */
export function watchInstallPrompt(): void {
    if (watching || typeof window === 'undefined') return;
    watching = true;
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault(); // no mini-infobar: our own button asks
        deferred = event as InstallPromptEvent;
        notify();
    });
    window.addEventListener('appinstalled', () => {
        deferred = null;
        notify();
    });
}

const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

/** Whether the browser offers to install fateboard right now. */
export const useCanInstall = () =>
    useSyncExternalStore(
        subscribe,
        () => deferred !== null,
        () => false,
    );

/** Shows the browser's install dialog. Resolves to whether the user installed. Never rejects. */
export async function promptInstall(): Promise<boolean> {
    const event = deferred;
    if (!event) return false;
    deferred = null;
    notify();
    try {
        await event.prompt();
        return (await event.userChoice).outcome === 'accepted';
    } catch {
        return false;
    }
}
