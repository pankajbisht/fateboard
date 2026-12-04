import type { FabricObject } from 'fabric';
import { hashText, MAX_THUMB_CHARS, type ClipInput } from '@/library/clip';

/** A copied selection bigger than this (photos) stays out of the Library; Ctrl+V still pastes it. */
const MAX_JSON_CHARS = 2_000_000;
const THUMB_SIDE = 160;

type Copied = FabricObject & { text?: string; size?: () => number };

/** A small PNG (WebP when the PNG is too big) of the object, or undefined. */
function thumbOf(src: FabricObject): string | undefined {
    const side = Math.max(src.getScaledWidth(), src.getScaledHeight(), 1);
    try {
        const el = src.toCanvasElement({ multiplier: Math.min(1, THUMB_SIDE / side) });
        let url = el.toDataURL('image/png');
        if (url.length > MAX_THUMB_CHARS) url = el.toDataURL('image/webp', 0.7);
        el.width = 0;
        el.height = 0;
        return url.length <= MAX_THUMB_CHARS ? url : undefined;
    } catch {
        return undefined; // a tainted image: the card shows the kind icon
    }
}

function nameOf(src: Copied): string {
    const count = typeof src.size === 'function' ? src.size() : 1;
    if (count > 1) return `${count} objects`;
    if (typeof src.text === 'string' && src.text.trim()) return src.text.trim().slice(0, 40);
    const type = src.type ?? 'object';
    return type.charAt(0).toUpperCase() + type.slice(1);
}

/** Ctrl+C / Ctrl+X on the canvas → a Library clip (docs/LIBRARY.md L2), or null when it is too big. */
export function objectsClip(src: FabricObject, props: readonly string[]): ClipInput | null {
    try {
        const json = src.toObject([...props]) as Record<string, unknown>;
        const text = JSON.stringify(json);
        if (text.length > MAX_JSON_CHARS) return null;
        return {
            kind: 'objects',
            name: nameOf(src as Copied),
            key: `objects:${hashText(text)}`,
            thumb: thumbOf(src),
            data: { json, width: src.getScaledWidth(), height: src.getScaledHeight() },
        };
    } catch (error) {
        console.error('[clipboard] the copied objects could not be kept in the Library:', error);
        return null;
    }
}
