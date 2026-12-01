import { Point, util, type Canvas, type FabricObject } from 'fabric';
import { creationScaleOf } from '@/lib/canvas/creationScale';
import { DEFAULT_CAMERA, parseCharacter } from '@/character/schema/parse';
import type { Character } from '@/character/schema/types';
import { parseScene } from '@/scene/schema/parse';
import type { Scene } from '@/scene/schema/types';
import type { ClipItem, ClipObjects } from '@/library/clip';

/** What placing a clip reads from the other slices. */
export interface ClipPeers {
    canvas: Canvas | null;
    boardMode?: 'design' | 'whiteboard' | null;
    pageWidth?: number;
    pageHeight?: number;
    clipboard?: FabricObject | null;
    paste?: () => Promise<void> | void;
    addProp?: (propId: string, opts?: { at?: { x: number; y: number } }) => Promise<boolean>;
    // the studio (one modal, two modes)
    characterStudioOpen?: boolean;
    studioMode?: 'character' | 'scene';
    addSceneActor?: (character?: Character) => void;
    addSceneProp?: (propId: string) => Promise<boolean>;
    openSceneStudio?: (start?: Scene) => Promise<void>;
    loadStudioCharacter?: (c: Character) => void;
    showToast?: (o: { message: string }) => void;
}

export type At = { x: number; y: number } | undefined;

const propIdOf = (data: unknown) => {
    const id = (data as { propId?: unknown } | null)?.propId;
    return typeof id === 'string' ? id : null;
};

const isObjects = (data: unknown): data is ClipObjects =>
    !!data && typeof data === 'object' && !!(data as ClipObjects).json;

/** Adds a built character / scene group at `at` (or the view's centre), selected. */
function addGroup(p: ClipPeers, canvas: Canvas, group: FabricObject, at: At) {
    const point = at ?? canvas.getVpCenter();
    group.scale(creationScaleOf(p));
    group.set({ left: point.x, top: point.y });
    group.setCoords();
    canvas.add(group);
    canvas.setActiveObject(group);
    canvas.requestRenderAll();
}

/** A clip on the page: the existing place / paste paths. Resolves to whether something was added. */
export async function placeClipOnPage(
    p: ClipPeers,
    clip: ClipItem,
    at: At,
    setClipboard?: (obj: FabricObject | null) => void,
): Promise<boolean> {
    const canvas = p.canvas;
    if (!canvas) return false;
    if (clip.kind === 'prop') {
        const id = propIdOf(clip.data);
        return !!id && (await p.addProp?.(id, at ? { at } : {})) === true;
    }
    if (clip.kind === 'character') {
        const character = parseCharacter(clip.data);
        if (!character) return false;
        const board = await import('@/character/board');
        const group = await board.buildCharacterObject({ character, camera: DEFAULT_CAMERA });
        if (!group) return false;
        addGroup(p, canvas, group, at);
        return true;
    }
    if (clip.kind === 'scene') {
        const scene = parseScene(clip.data);
        if (!scene) return false;
        const board = await import('@/scene/board');
        const group = await board.buildSceneObject({ scene });
        if (!group) return false;
        addGroup(p, canvas, group, at);
        return true;
    }
    if (!isObjects(clip.data) || !p.paste || !setClipboard) return false;
    // objects: through the layers slice's paste path (the same clone, origins and history as Ctrl+V)
    const [obj] = await util.enlivenObjects<FabricObject>([clip.data.json]);
    if (!obj) return false;
    if (at) obj.setPositionByOrigin(new Point(at.x, at.y), 'center', 'center');
    const keep = p.clipboard ?? null;
    setClipboard(obj);
    try {
        await p.paste();
    } finally {
        setClipboard(keep); // Ctrl+V still pastes the last Ctrl+C
    }
    return true;
}

/** A clip in the open studio (docs/LIBRARY.md L4). Resolves to false when the studio cannot use it. */
export async function placeClipInStudio(p: ClipPeers, clip: ClipItem): Promise<boolean> {
    if (p.studioMode === 'scene') {
        if (clip.kind === 'character') {
            const character = parseCharacter(clip.data);
            if (character) p.addSceneActor?.(character);
            return !!character;
        }
        if (clip.kind === 'prop') {
            const id = propIdOf(clip.data);
            return !!id && (await p.addSceneProp?.(id)) === true;
        }
        if (clip.kind === 'scene') {
            const scene = parseScene(clip.data);
            if (scene) await p.openSceneStudio?.(scene);
            return !!scene;
        }
        return false;
    }
    if (clip.kind !== 'character') return false;
    const character = parseCharacter(clip.data);
    if (character) p.loadStudioCharacter?.(character);
    return !!character;
}
