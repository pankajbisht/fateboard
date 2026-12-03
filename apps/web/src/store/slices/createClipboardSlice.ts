import type { Canvas, FabricObject } from 'fabric';
import { clipStorage } from '@/lib/storage';
import { CUSTOM_PROPS } from '@/lib/serialization';
import { markBoardCopy } from '@/lib/clipboard/systemClip';
import {
    addClip,
    CLIP_DRAG_TYPE,
    parseClip,
    trimClips,
    type ClipInput,
    type ClipItem,
} from '@/library/clip';
import type { ToastOptions } from './createDialogSlice';
import { placeClipInStudio, placeClipOnPage, type ClipPeers } from './clipboard/placeClip';
import { objectsClip } from './clipboard/objectsClip';
import type { SliceCreator } from '../types';

/**
 * Library clipboard (docs/LIBRARY.md L2–L4): collects saved characters and scenes, imported props and canvas
 * copies automatically; the Library panel shows them with the saved libraries. Ctrl+V keeps pasting the last
 * Ctrl+C (the layers slice's `clipboard`); this slice never changes that.
 */
export interface ClipboardSlice {
    clipItems: ClipItem[];
    clipStatus: 'idle' | 'loading' | 'ready' | 'error';
    loadClips: () => Promise<void>;
    /** Adds an item on top (the same thing again moves to the top). Never throws. */
    pushClip: (input: ClipInput) => Promise<void>;
    pinClip: (id: string, pinned: boolean) => Promise<void>;
    renameClip: (id: string, name: string) => Promise<void>;
    /** Removes an item; a toast offers Undo. */
    removeClip: (id: string) => Promise<boolean>;
    /** Uses an item: into the open studio, else on the page (`at` = page point of a drop). */
    applyClip: (id: string, at?: { x: number; y: number }) => Promise<boolean>;
    /** Uses a saved item (My characters, scenes, props) the same way, without adding it to the clipboard. */
    placeClipData: (input: ClipInput, at?: { x: number; y: number }) => Promise<boolean>;
}

type Peers = ClipboardSlice &
    ClipPeers & {
        showToast?: (o: ToastOptions) => void;
        isPageSwitching?: boolean;
        _isRestoring?: boolean;
    };

type DragLike = {
    dataTransfer?: {
        types?: readonly string[] | DOMStringList;
        getData: (t: string) => string;
    } | null;
    preventDefault?: () => void;
};
/** The props a canvas copy keeps (the layers slice's clone list: layer ids + every saved custom prop). */
const COPY_PROPS = [...new Set(['id', 'name', '_locked', ...CUSTOM_PROPS])];

const carriesClip = (e: DragLike | undefined) =>
    !!e?.dataTransfer?.types && Array.from(e.dataTransfer.types).includes(CLIP_DRAG_TYPE);

export const createClipboardSlice: SliceCreator<ClipboardSlice> = (set, get, store) => {
    const peers = () => get() as Peers;
    const toast = (message: string) => peers().showToast?.({ message });
    let loading: Promise<void> | null = null;

    const setList = (raw: unknown[]) =>
        set(
            {
                clipItems: trimClips(raw.map(parseClip).filter((c): c is ClipItem => !!c)),
                clipStatus: 'ready',
            },
            false,
            'clipboard/list',
        );

    /** Read-modify-write of the stored list: items this build cannot read are kept as they are. */
    const update = async (fn: (list: ClipItem[]) => ClipItem[]) => {
        const next = await clipStorage.update((raw) => {
            const known = raw.map(parseClip);
            const unknown = raw.filter((_, i) => !known[i]);
            return [...fn(known.filter((c): c is ClipItem => !!c)), ...unknown];
        });
        setList(next);
    };

    const ensureLoaded = () => {
        if (get().clipStatus === 'ready') return Promise.resolve();
        return (loading ??= get()
            .loadClips()
            .finally(() => (loading = null)));
    };

    // drops of Library cards on the page (the props slice handles its own payload)
    let bound: Canvas | null = null;
    let unbind: (() => void) | null = null;
    const bindDrops = (canvas: Canvas) => {
        const onOver = ({ e }: { e?: DragLike }) => {
            if (carriesClip(e)) e?.preventDefault?.();
        };
        const onDrop = ({
            e,
            scenePoint,
        }: {
            e?: DragLike;
            scenePoint?: { x: number; y: number };
        }) => {
            const p = peers();
            if (!carriesClip(e) || p.isPageSwitching || p._isRestoring) return;
            e?.preventDefault?.();
            const id = e?.dataTransfer?.getData(CLIP_DRAG_TYPE) ?? '';
            if (id)
                void get().applyClip(
                    id,
                    scenePoint ? { x: scenePoint.x, y: scenePoint.y } : undefined,
                );
        };
        const offs = [canvas.on('dragover', onOver as never), canvas.on('drop', onDrop as never)];
        return () => offs.forEach((off) => off());
    };
    // Ctrl+C / Ctrl+X: the layers slice sets `clipboard`; that copy also goes into the Library, after the
    // keystroke (the thumbnail is drawn then). Our own temporary `clipboard` (applying an Objects clip) is skipped.
    let copied: FabricObject | null = null;
    let ownWrite = false;
    const setClipboard = (obj: FabricObject | null) => {
        ownWrite = true;
        try {
            set({ clipboard: obj }, false, 'clipboard/paste');
        } finally {
            ownWrite = false;
        }
    };
    store?.subscribe?.((state: Peers) => {
        const now = state.clipboard ?? null;
        if (now !== copied) {
            copied = now;
            if (now && !ownWrite) {
                void markBoardCopy(); // Ctrl+V then knows this copy is the newest
                setTimeout(() => {
                    const clip = objectsClip(now, COPY_PROPS);
                    if (clip) void get().pushClip(clip);
                }, 0);
            }
        }
        const canvas = state.canvas ?? null;
        if (canvas === bound) return;
        unbind?.();
        unbind = null;
        bound = canvas;
        if (canvas) unbind = bindDrops(canvas);
    });

    /** Into the open studio, else on the page. Never throws. */
    const use = async (clip: ClipItem, at?: { x: number; y: number }): Promise<boolean> => {
        const p = peers();
        try {
            if (p.characterStudioOpen) {
                const ok = await placeClipInStudio(p, clip);
                if (!ok)
                    toast(
                        `${clip.name} cannot go into this studio. Close it to add it to the page.`,
                    );
                return ok;
            }
            const ok = await placeClipOnPage(p, clip, at, setClipboard);
            if (!ok) toast(`Could not add "${clip.name}".`);
            return ok;
        } catch (err) {
            console.error('[clipboard] could not use the item', err);
            toast(`Could not add "${clip.name}".`);
            return false;
        }
    };

    return {
        clipItems: [],
        clipStatus: 'idle',

        loadClips: async () => {
            set({ clipStatus: 'loading' }, false, 'clipboard/loading');
            try {
                setList(await clipStorage.loadLibrary());
            } catch (err) {
                console.error('[clipboard] not read', err);
                set({ clipStatus: 'error' }, false, 'clipboard/error');
            }
        },

        pushClip: async (input) => {
            try {
                await ensureLoaded();
                await update((list) => addClip(list, input));
            } catch (err) {
                console.error('[clipboard] not saved', err);
            }
        },

        pinClip: async (id, pinned) => {
            try {
                await update((list) => list.map((c) => (c.id === id ? { ...c, pinned } : c)));
            } catch (err) {
                console.error('[clipboard] not saved', err);
                toast('Could not change the clipboard.');
            }
        },

        renameClip: async (id, name) => {
            const clean = name.trim().slice(0, 120);
            if (!clean) return;
            try {
                await update((list) => list.map((c) => (c.id === id ? { ...c, name: clean } : c)));
            } catch (err) {
                console.error('[clipboard] not saved', err);
                toast('Could not rename the item.');
            }
        },

        removeClip: async (id) => {
            const item = get().clipItems.find((c) => c.id === id);
            if (!item) return false;
            try {
                await update((list) => list.filter((c) => c.id !== id));
            } catch (err) {
                console.error('[clipboard] not saved', err);
                toast('Could not remove the item.');
                return false;
            }
            peers().showToast?.({
                message: `Removed "${item.name}" from the clipboard`,
                actionLabel: 'Undo',
                onAction: () =>
                    void update((list) =>
                        trimClips([item, ...list.filter((c) => c.id !== id)]),
                    ).catch((err) => console.error('[clipboard] undo failed', err)),
            });
            return true;
        },

        applyClip: async (id, at) => {
            const clip = get().clipItems.find((c) => c.id === id);
            return clip ? use(clip, at) : false;
        },

        placeClipData: (input, at) =>
            use({ ...input, v: 1, id: 'saved', createdAt: 0, pinned: false }, at),
    };
};
