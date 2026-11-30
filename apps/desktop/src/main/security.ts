import type { App, Session, Shell } from 'electron';
import { isAppUrl, isPermissionAllowed, isSafeExternalUrl } from './policy';

/**
 * Applies the policy (policy.ts) to every web contents and the session:
 * - the page can never navigate away from app://fateboard (links to https / mailto open outside);
 * - new windows and <webview> are refused;
 * - permissions are denied unless the policy allows them.
 */
export function installSecurityHandlers(app: App, session: Session, shell: Shell): void {
    session.setPermissionRequestHandler((contents, permission, callback, details) => {
        const url = details.requestingUrl || contents.getURL();
        const mediaTypes = 'mediaTypes' in details ? details.mediaTypes : undefined;
        callback(isPermissionAllowed(permission, url, { mediaTypes }));
    });
    session.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
        const mediaType = 'mediaType' in details ? details.mediaType : undefined;
        const mediaTypes = mediaType && mediaType !== 'unknown' ? [mediaType] : undefined;
        return isPermissionAllowed(permission, requestingOrigin, { mediaTypes });
    });

    app.on('web-contents-created', (_event, contents) => {
        const blockNavigation = (event: { preventDefault: () => void }, url: string) => {
            if (isAppUrl(url)) return;
            event.preventDefault();
            if (isSafeExternalUrl(url)) void shell.openExternal(url);
        };
        contents.on('will-navigate', blockNavigation);
        contents.on('will-redirect', blockNavigation);
        contents.on('will-attach-webview', (event) => event.preventDefault());
        contents.setWindowOpenHandler(({ url }) => {
            if (isSafeExternalUrl(url)) void shell.openExternal(url);
            return { action: 'deny' };
        });
    });
}
