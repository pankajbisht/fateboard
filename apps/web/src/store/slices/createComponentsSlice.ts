import { Group, Rect, type Canvas, type FabricObject } from 'fabric';
import {
    MAX_COMPONENTS,
    definitionOf,
    mapInstances,
    mergeInstance,
    parseComponents,
    plainInstance,
    tagParts,
    type ComponentDef,
    type Json,
} from '@/lib/components/componentModel';
import { buildObject, rebuildAt, toJson } from '@/lib/components/buildInstance';
import {
    DEFAULT_AUTO_LAYOUT,
    applyAutoLayout,
    autoLayoutOf,
    orderAsSeen,
    type AutoLayout,
    type LayoutPart,
} from '@/lib/canvas/autoLayout';
import { canEnterGroup, groupOf, refitParts } from '@/lib/canvas/groupEdit';
import type { SliceCreator } from '../types';
import type { ToastOptions } from './createDialogSlice';

/** Components with overrides and auto layout (2026-12-03); rules in lib/components and lib/canvas/autoLayout. */
export interface ComponentsSlice {
    componentDefs: ComponentDef[];
    /** Makes the selection a component (several objects are grouped first); it becomes the first copy. */
    createComponent: (name?: string) => string | null;
    /** A new copy in the middle of the view. */
    insertComponent: (id: string) => Promise<boolean>;
    /** The selected copy becomes the component; every other copy follows, on all pages, and keeps its own changes. */
    updateComponent: () => Promise<boolean>;
    /** Takes back what was changed on the selected copies. */
    resetInstances: () => Promise<boolean>;
    /** The selected copies become plain objects. */
    detachInstances: () => boolean;
    renameComponent: (id: string, name: string) => void;
    /** Copies keep their look; a toast offers Undo. */
    removeComponent: (id: string) => boolean;
    /** The project's components when one is opened (undefined = a file without any). */
    loadComponents: (input: unknown) => void;

    /** Auto layout of the selected group (several objects are grouped first); null turns it off. */
    setAutoLayout: (patch: Partial<AutoLayout> | null, opts?: { history?: boolean }) => boolean;
    /** The background that fits the parts, on or off. */
    setLayoutFrame: (on: boolean) => boolean;
    /** Lays out the groups around these objects again (history calls it with every recorded change; `dragged`: by hand). */
    syncAutoLayout: (sources?: unknown[], dragged?: boolean) => void;
}

type Copy = FabricObject & { componentId?: string; componentPart?: string; id?: string };
type PageRec = { id: string; canvasJSON?: unknown };
type Peers = {
    canvas?: Canvas | null;
    pages?: PageRec[];
    currentPageId?: string | null;
    groupLayers?: () => void;
    fitTextShape?: (shape: FabricObject) => void;
    updateFromFabric?: (o?: FabricObject) => void;
    saveState?: (immediate?: boolean) => void;
    persist?: () => void;
    showToast?: (o: ToastOptions) => void;
};

export const createComponentsSlice: SliceCreator<ComponentsSlice> = (set, get) => {
    const peers = () => get() as unknown as Peers;
    const find = (id: unknown) => get().componentDefs.find((c) => c.id === id);
    const write = (componentDefs: ComponentDef[], action: string) => {
        set({ componentDefs }, false, `components/${action}`);
        peers().persist?.();
    };
    const unlocked = () =>
        (peers().canvas?.getActiveObjects() ?? []).filter(
            (o) => !o.excludeFromExport && !(o as { _locked?: boolean })._locked,
        ) as Copy[];
    const copies = () => unlocked().filter((o) => find(o.componentId));

    /** The one selected object; several are grouped first. */
    const single = (): Copy | null => {
        if (unlocked().length > 1) peers().groupLayers?.();
        const picked = unlocked();
        return picked.length === 1 ? picked[0]! : null;
    };

    /** Puts rebuilt objects in the place of the old ones. One undo step with the changes around it. */
    const swap = (canvas: Canvas, pairs: [FabricObject, FabricObject][]) => {
        const picked = canvas.getActiveObjects();
        canvas.discardActiveObject();
        for (const [old, now] of pairs) {
            const index = canvas.getObjects().indexOf(old);
            if (index < 0) continue;
            canvas.remove(old);
            canvas.insertAt(index, now); // object:added: text shapes get their parts back
            if ((now as { isTextShape?: boolean }).isTextShape) peers().fitTextShape?.(now);
        }
        const swapped = new Map(pairs);
        const again = picked.map((o) => swapped.get(o) ?? o).filter((o) => o.canvas === canvas);
        if (again.length === 1) canvas.setActiveObject(again[0]!);
        canvas.requestRenderAll();
    };

    /** Every copy of `id` on the open page through `change`, rebuilt; null when the page changed meanwhile. */
    const rebuildBoard = async (id: string, change: (mine: Json) => Json, skip?: FabricObject) => {
        const { canvas, currentPageId } = peers();
        const pairs: [FabricObject, FabricObject][] = [];
        for (const o of canvas?.getObjects() ?? []) {
            if (o === skip || o.excludeFromExport) continue;
            const json = toJson(o);
            const next = mapInstances(json, id, change);
            const now = next === json ? null : await rebuildAt(o, next);
            if (now) pairs.push([o, now]);
        }
        const stay = peers().canvas === canvas && peers().currentPageId === currentPageId;
        return stay ? pairs : null;
    };

    /** The saved pages that are not open: their objects are rebuilt too, so changed texts get their right size. */
    const rebuildPages = async (id: string, change: (mine: Json) => Json) => {
        const changed = new Map<unknown, unknown>();
        for (const page of peers().pages ?? []) {
            const json = page.canvasJSON as Json | null | undefined;
            if (page.id === peers().currentPageId || !Array.isArray(json?.objects)) continue;
            const objects = await Promise.all(
                (json.objects as Json[]).map(async (o) => {
                    const next = mapInstances(o, id, change);
                    const now = next === o ? null : await rebuildAt(o, next);
                    return now ? toJson(now) : o;
                }),
            );
            if (objects.some((o, i) => o !== (json.objects as Json[])[i]))
                changed.set(json, { ...json, objects });
        }
        return changed;
    };

    const nextName = () => {
        const names = new Set(get().componentDefs.map((c) => c.name));
        let n = 1;
        while (names.has(`Component ${n}`)) n++;
        return `Component ${n}`;
    };

    /** Relayouts a group and the groups around it, from the inside out. */
    const layoutUp = (o: FabricObject | null) => {
        for (let g = o; g; g = groupOf(g)) {
            if (!applyAutoLayout(g)) continue;
            const outer = groupOf(g);
            if (outer) refitParts(outer);
        }
    };

    return {
        componentDefs: [],

        createComponent: (name) => {
            if (get().componentDefs.length >= MAX_COMPONENTS) return null;
            const { saveState, canvas } = peers();
            const o = single();
            if (!canvas || !o || groupOf(o)) return null;
            saveState?.(true);
            const id = crypto.randomUUID();
            tagParts(o);
            o.componentId = id;
            const def = {
                id,
                name: name?.trim().slice(0, 80) || nextName(),
                json: definitionOf(toJson(o), id),
            };
            write([...get().componentDefs, def], 'create');
            saveState?.(true);
            return id;
        },

        insertComponent: async (id) => {
            const def = find(id);
            const { canvas } = peers();
            if (!def || !canvas) return false;
            try {
                const o = (await buildObject({ ...def.json, componentId: id })) as Copy | null;
                if (!o || peers().canvas !== canvas) return false;
                o.setPositionByOrigin(canvas.getVpCenter(), 'center', 'center');
                o.setCoords();
                canvas.add(o); // object:added → history, layers, autosave
                canvas.setActiveObject(o);
                canvas.requestRenderAll();
                return true;
            } catch (err) {
                console.error('[components] could not insert a copy:', err);
                return false;
            }
        },

        updateComponent: async () => {
            const source = copies()[0];
            const before = find(source?.componentId);
            const { canvas, saveState } = peers();
            if (!canvas || !source || !before || copies().length !== 1 || groupOf(source))
                return false;
            try {
                saveState?.(true); // an edit still waiting is its own undo step
                tagParts(source);
                const json = definitionOf(toJson(source), before.id);
                const follow = (mine: Json) => mergeInstance(before.json, json, mine);
                const pages = await rebuildPages(before.id, follow);
                const pairs = await rebuildBoard(before.id, follow, source);
                if (!pairs) return false;
                swap(canvas, pairs);
                set(
                    {
                        componentDefs: get().componentDefs.map((c) =>
                            c.id === before.id
                                ? { ...c, json }
                                : // a copy inside another component follows as well
                                  { ...c, json: mapInstances(c.json, before.id, follow) },
                        ),
                        ...(pages.size && {
                            pages: peers().pages?.map((p) =>
                                pages.has(p.canvasJSON)
                                    ? { ...p, canvasJSON: pages.get(p.canvasJSON) }
                                    : p,
                            ),
                        }),
                    } as Partial<ComponentsSlice>,
                    false,
                    'components/update',
                );
                saveState?.(true);
                peers().persist?.();
                return true;
            } catch (err) {
                console.error('[components] could not update the copies:', err);
                return false;
            }
        },

        resetInstances: async () => {
            const { canvas, saveState, currentPageId } = peers();
            const picked = copies().filter((o) => !groupOf(o));
            if (!canvas || !picked.length) return false;
            try {
                saveState?.(true);
                canvas.discardActiveObject(); // a multi-selection's objects get page coordinates again
                const pairs: [FabricObject, FabricObject][] = [];
                for (const o of picked) {
                    const def = find(o.componentId);
                    const now = def && (await rebuildAt(o, plainInstance(def.json, toJson(o))));
                    if (now) pairs.push([o, now]);
                }
                if (peers().canvas !== canvas || peers().currentPageId !== currentPageId)
                    return false;
                if (picked.length === 1) canvas.setActiveObject(picked[0]!);
                swap(canvas, pairs);
                saveState?.(true);
                return pairs.length > 0;
            } catch (err) {
                console.error('[components] could not reset the copies:', err);
                return false;
            }
        },

        detachInstances: () => {
            const picked = unlocked().filter((o) => o.componentId);
            if (!picked.length) return false;
            const forget = (o: Copy) => {
                delete o.componentId;
                delete o.componentPart;
                // a copy of another component inside stays one
                for (const p of ((o as Copy & { _objects?: Copy[] })._objects ?? []) as Copy[])
                    if (p.componentId) delete p.componentPart;
                    else forget(p);
            };
            picked.forEach(forget);
            peers().saveState?.(true);
            peers().persist?.();
            return true;
        },

        renameComponent: (id, name) => {
            const clean = name.trim().slice(0, 80);
            if (!clean) return;
            write(
                get().componentDefs.map((c) => (c.id === id ? { ...c, name: clean } : c)),
                'rename',
            );
        },

        removeComponent: (id) => {
            const def = find(id);
            if (!def) return false;
            write(
                get().componentDefs.filter((c) => c.id !== id),
                'remove',
            );
            peers().showToast?.({
                message: `Removed the component "${def.name}". Its copies stay as they are.`,
                actionLabel: 'Undo',
                onAction: () =>
                    write([...get().componentDefs.filter((c) => c.id !== id), def], 'restore'),
            });
            return true;
        },

        loadComponents: (input) =>
            set({ componentDefs: parseComponents(input) }, false, 'components/load'),

        setAutoLayout: (patch, opts = {}) => {
            const { canvas, saveState, updateFromFabric } = peers();
            const picked = patch ? single() : unlocked()[0];
            if (!canvas || !(picked instanceof Group) || !canEnterGroup(picked)) return false;
            const before = autoLayoutOf(picked);
            const next = patch && { ...(before ?? DEFAULT_AUTO_LAYOUT), ...patch };
            picked.set({ autoLayout: next } as object);
            if (!before) orderAsSeen(picked);
            layoutUp(picked);
            canvas.requestRenderAll();
            updateFromFabric?.(picked);
            if (opts.history !== false) saveState?.();
            return true;
        },

        setLayoutFrame: (on) => {
            const { canvas, saveState, updateFromFabric } = peers();
            const group = unlocked()[0];
            if (!canvas || !(group instanceof Group) || !autoLayoutOf(group)) return false;
            const frame = (group.getObjects() as LayoutPart[]).find((p) => p.layoutFrame);
            if (on === !!frame) return false;
            if (frame) group.remove(frame);
            else {
                const { x, y } = group.getPointByOrigin('left', 'top');
                const rect = new Rect({
                    ...{ left: x, top: y, originX: 'left', originY: 'top', width: 10, height: 10 },
                    ...{ fill: '#e5e7eb', stroke: null, strokeWidth: 0, rx: 12, ry: 12 },
                    ...{ name: 'Background', layoutFrame: true },
                } as object);
                group.insertAt(0, rect); // takes page coordinates
            }
            layoutUp(group);
            refitParts(group);
            canvas.requestRenderAll();
            updateFromFabric?.(group);
            saveState?.();
            return true;
        },

        syncAutoLayout: (sources, dragged) => {
            const list = (sources ?? peers().canvas?.getActiveObjects() ?? []) as FabricObject[];
            for (const o of list) {
                const group = groupOf(o);
                if (o?.group && !group) continue; // in a multi-selection: it follows when it is let go
                if (dragged && group) orderAsSeen(group);
                layoutUp(o);
            }
        },
    };
};
