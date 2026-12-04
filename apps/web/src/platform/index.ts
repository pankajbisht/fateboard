import { desktopBridge } from './bridge';
import { desktopPlatform } from './desktop';
import type { Platform } from './types';
import { webPlatform } from './web';

/**
 * Where the editor runs (DESKTOP.md D0, 2026-12-01). Picked at run time: the desktop app loads the same web build
 * (it consumes `dist/`, never the source), and its preload provides `window.fateboard`.
 */
let chosen: Platform | null = null;
export function platform(): Platform {
    if (!chosen) {
        const bridge = desktopBridge();
        chosen = bridge ? desktopPlatform(bridge) : webPlatform;
    }
    return chosen;
}

export type { OpenedFile, Platform, SaveRequest } from './types';
export type { DesktopBridge, DesktopFile, LocalAiAnswer, LocalAiRequest } from './bridge';
