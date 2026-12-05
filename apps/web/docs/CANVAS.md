# Canvas (Fabric.js) lifecycle

> Installed: **fabric 7.1.0**. Code comments say "v6" throughout. v7 breaking changes that matter here:
> default `originX/originY` is now **center/center**; `stopContextMenu`/`fireRightClick`/`fireMiddleClick` are
> deprecated and their defaults changed; text positioning changed. Source: `node_modules/fabric/CHANGELOG.md`
> (7.0.0). Always pass `originX/originY` explicitly when creating objects.

## Init

Mount path: `pages/Editor/Editor.tsx` → `<CanvasBoard mode pageSize>` → `CanvasSurface` (keyed by mode).

`CanvasSurface` lifecycle effect (runs once per mount):

1. Creates `<canvas>` in code and appends it to `hostRef` (JSX canvas breaks React unmount, since Fabric re-parents it).
2. `useStore.getState().init(el, host)` (Canvas slice):
    1. Guard: returns if `el` is missing or a canvas already exists.
    2. `create(el, container)` → `new fabric.Canvas(el, { backgroundColor: fateboardCanvasConfig.bg, preserveObjectStacking: true, stopContextMenu: true })`; stores `cw/ch` from the container **only if `settings.freehand`**.
    3. `mount(canvas)` → `set({ canvas })`.
    4. `defaultSettings()` → `setPageFormat(settings.format, settings.orientation)` (page slice → `applyPageSize` → `setDimensions` + VPT + `drawBackground`) and `setBrush()`.
    5. `loadLib(canvas)` → `geditor = new MultiStopGradientTool(canvas, () => get().fill)`.
    6. `registerCanvasEvents(canvas)` (see Events) + `installShapeBehavior(canvas)`.
    7. Adds `beforeunload`/`pagehide` → save on unload (pending change → IndexedDB write + synchronous rescue copy, BUG-292).
    8. Async `restoreFromStorage()` (takes `persistLock`, reads the project from IndexedDB via `projectStorage.load()` → `importProject(project)`; an old opendb `drawJson` board → `importJSON(saved, {persist:false})`), then `initPages()`.
3. Back in `CanvasSurface`: sets `stopContextMenu`, wires the `contextmenu` canvas event to `openMenu(...)`, adds
   `calcOffset` refreshers (pointerdown/enter, scroll, resize), then `initHistory()`. Content comes only from step 2.8
   (the autosaved project), so nothing races on the canvas (BUG-016 fixed).
4. Further effects:
    - **Whiteboard:** ResizeObserver → `setDimensions(host size)`; a CSS dot-grid overlay follows the VPT on
      `after:render`.
    - **Design:** default page `DEFAULT_CANVAS_PRESET` = Presentation 16:9 (1920 × 1080), white artboard with a soft
      shadow. `setDimensions(preset, {backstoreOnly:true})` and `setDimensions(fitSize, {cssOnly:true})`, so the
      document stays at true pixels and only CSS is scaled. Rulers + artboard are DOM.
    - Floating text toolbar position recomputed on `after:render`.
5. Other slices/panels attach on their own: Notebook (via `store.subscribe` on `canvas` change), LayersPanel →
   `bindLayerEvents`, AnimationPanel → `bindAutoKey` (leaving the tab pauses playback and turns auto-key off, BUG-181), PagePanel → `initPages` + autosave listener, Brush hooks.

## Dispose

`CanvasSurface` cleanup: remove listeners,
`dispose()`:
`closeShapeTextEditor(true)` → `flushPersist()` → detach pan + unload handlers → `unregisterCanvasEvents` →
**`set({ canvas: null, geditor: null, … })` synchronously** → `await canvas.dispose()`. Because the null happens
before the await, a new surface can `init()` immediately.

Not unregistered on dispose (relies on the canvas being garbage collected): shape behaviour, notebook (detached via
subscribe), brush hooks, layer events (LayersPanel unmount), history events (never registered).

## Events

Registered by `createCanvasSlice.registerCanvasEvents`:

| Fabric event                                                     | Handler                 | Effect                                                                                                                           |
| ---------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `selection:created`, `selection:updated`                         | `handleSelectionChange` | skip connector handles; `filterUnlockedSelection`; `hasActiveShape`; `fillMode`; `setToolbar`; `updateFromFabric`; `saveState()` |
| `selection:cleared`                                              | `handleSelectionClear`  | reset toolbar/fillMode, `clearGradientSession`                                                                                   |
| `mouse:down`                                                     | `handleMouseDown`       | no-op                                                                                                                            |
| `mouse:dblclick`                                                 | `handleDBLClick`        | `editShapeText` for text shapes                                                                                                  |
| `object:modified`                                                | `handleObjectChange`    | `updateMaster` (linked clones) + `persist()`                                                                                     |
| `object:added`, `object:removed`, `path:created`, `text:changed` | `handlePersistEvent`    | `persist()` unless helper (`excludeFromExport`) or node handle                                                                   |
| `object:scaling`, `before:render`                                | `handleSizeEvents` (`lib/canvas/handleSize`) | scaling floor of `MIN_OBJECT_CSS` screen px per axis (24 mouse / 40 touch; a thinner axis can't shrink further), anchor kept, no flip past the anchor (`lockScalingFlip` default via `applyFabricChrome`, not serialized), then `handleTransformSync`; active object's corners sized in CSS px (`CORNER_CSS` 8 / 12, touch hit 44 stays invisible) via `canvasPxPerCss`, since the design page is CSS-scaled and Fabric sizes corners in canvas px |

Other listeners (by owner): Pan (`mouse:wheel/down/move/up`, only while `activeTool==='pan'`); Shape
(`object:added` rehydrate, `object:scaling`, `object:modified`, `selection:cleared/updated` bake text shapes +
connector behaviour + shape text toolbar); Layers (`object:added/removed/modified`, `selection:*`, `after:render` lock
badges); Notebook (`object:moving/scaling` run first, `mouse:down/up`, `selection:cleared`, `after:render` guides;
patches `_renderBackground` for the grid); Animation (`selection:created/updated`, `object:modified` for auto-key);
PagePanel (`object:added/removed/modified`, `path:created` → 500 ms `saveCurrentPage`); CanvasBoard (`contextmenu`,
`after:render` grid/toolbar, text float or node float); Text tool (`mouse:down/move/up` + window `keydown` Escape, only while
`activeTool==='text'`, `slices/text/textTool`); Text lists (`text:editing:entered`, `mouse:up` checklist clicks); Table
(`mouse:down:before/up/dblclick`, `selection:*`, `object:scaling/modified/added`, `after:render` cell frame); NodeEditor (`mouse:dblclick` for the canvas' lifetime: Select →
node editing; while the Node tool is active `mouse:down/move` + window `keydown` Escape; while editing, the
`PathNodeEditor` own `mouse:down/move/up/dblclick`, `after:render` overlay and capture-phase `keydown`).

Rule for new code: register in one place, keep the returned disposer (Fabric 6+ `canvas.on` returns an off
function), and unregister on dispose.

## Object serialization

Fabric drops custom properties unless they are passed to `toObject(props)`. There is **one** list, `CUSTOM_PROPS`, and
one writer, `serializeCanvas(canvas)` (`lib/serialization.ts`, BUG-003). It is used by undo snapshots, autosave (the
project), page capture, `exportJSON` / `saveBoard`, the mode-switch snapshot and Export → JSON; Layers copy / paste /
duplicate clone with `CUSTOM_PROPS` too. `src/__tests__/oneSerializeList.test.ts` fails on any other canvas-level
`toObject` / `toJSON`. Only exception: Share (`ExtraBar`, `canvas.toJSON()`, BUG-028 waits on Q6).
`CUSTOM_PROPS` also holds one **canvas-level** prop, `docLayers` (the page's layers, 2026-11-17): Fabric's canvas
`toObject(props)` picks listed canvas props and `loadFromJSON` sets them back (`this.set(serialized)`), so the layer
list travels with every snapshot, page and save. Objects carry `layerId`.

`serializeCanvas` writes two kinds of objects with values other than their live ones (swapped in, serialized, swapped
back):

| Object state                                                                | Written with                                                                        | Why                                        |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------ |
| text box in typing mode                                                     | its `_savedProps` (selectable, movement locks…)                                     | Fabric locks a text box while editing      |
| shown mid-animation (`__animRest`, set by `animation/engine.applyTracksAt`) | the rest values of the props its track animates, and the full text for a typewriter | saves never hold animated values (BUG-011) |
| a rig bone shown posed (`__animRest` + runtime `__rigRest`, set by `animation/rig/rigModel.applyRigAt`) | its rest transform (left, top, angle, scale, skew) | the parent's swing is never saved into the part |

Custom props in use: `id`, `name` (layers), `_locked` (lock), `customId`, `customType` (`'shape'`,
`'connector-handle'`…), `shapeId`, `isTextShape`, `textInset` (text-in-shape), `connectorData` (connectors), `animId`
(animation; also the bone id of a rig), `rig` (cut-out rig bone: parent, pivot, pin, bind), `isFreehand` (brush), `layerBlur` (layer blur radius, BUG-220), `paintStack` (extra fills and strokes, inner shadow;
plain data, replaced and never changed in place), `excludeFromExport`/`excludeFromLayers`/`excludeFromSnap`/`isHelper`/`_isHelper`
(helpers), `linkId` (linked clones, saved), `__thumbRev`, `__text`, `__box`, `__group` (runtime-only refs). The old
`__master` / `__instances` clone refs are gone (2026-11-07): links are the saved `linkId`.

**Classes of our own (2026-11-16):** `StampStroke` (`lib/brushes/stamp/StampStroke.ts`, registered with Fabric's
`classRegistry`) serializes its own data (`stampPoints`, `stampParams`, `stampColor`, `stampSize`, `stampSeed`,
`brushId`) in its `toObject`, like a Path's `path`: it is the object's geometry, not a feature prop, so it also
survives `clone()` (copy / paste, symmetry copies). Its SVG export is an embedded PNG at 2 ×.

**Fabric patches (installed once from `RootLayout`, before any canvas draws):** `installLayerBlur()` wraps
`FabricObject.prototype.render` in `ctx.filter = blur(px)` (radius × the context's device scale × the object's scale;
a JS box blur where `ctx.filter` is missing) and `_createBaseSVGMarkup` in an `feGaussianBlur` filter;
`installCrispCache()` (`lib/canvas/crispCache.ts`) makes `shouldCache()` false for an object whose cache would pass
Fabric's `maxCacheSideLimit` / `perfLimitSizeTotal` (it would be stretched, so it draws as vectors instead), unless it
`needsItsOwnCache()`; `installMissingImages()` (`lib/canvas/missingImage.ts`, BUG-159) wraps `FabricImage.fromObject`
(every load path: page open, undo, paste, clips) so an image that fails to load becomes a grey crossed placeholder
that saves its original `src`, filters and crop instead of being dropped by `enlivenObjects` (`missingSourceOf(obj)`
gives that source). Template photos are placed as `data:` URLs (`lib/fileFormat/embedImage.ts`).

`installPaintStack()` (`lib/canvas/paintStackRender.ts`, 2026-12-03; SVG in `paintStackSvg.ts`) draws `paintStack`: each extra
paint is one more pass of the object's own fill / stroke routine with another paint swapped in; such an object always has its
own cache (shadow and opacity apply to the whole), made larger for strokes wider than its own (`strokeOverflow`, also in the
export box). Fabric's bounding box does not grow: selection and snapping use the object itself. The inner shadow is made
offscreen from the silhouette with canvas shadows and turns with the object. Percentage **stroke gradients** are turned into
pixels (`pixelGradient`) instead of Fabric's bitmap pattern. `installConicGradient()` (`conicGradient.ts`) adds the gradient
type `conic` to `fabric.Gradient`: center (x1, y1), start direction (x2, y2); in SVG a pattern of 180 wedges.

Runtime-only refs (`__*`, including `__animRest`) are never serialized and must be rebuilt after every load (`rehydrateTextShape` does this for text shapes; linked clones have no
rebuild).

Loading: always `await canvas.loadFromJSON(json)` (Promise in v6+; the 2nd arg is a per-object **reviver**, not a
completion callback). Only the canvas, pages and undo slices call it; other code uses the `importJSON` action
(`src/__tests__/oneLoader.test.ts`, BUG-014 / 101 / 016). Wrap loads with `persistLock` (`importJSON` does) and
`pauseHistory/resumeHistory`.

## History / snapshots

`createUndoRedoSlice` keeps `undoStack: string[]` (JSON). Invariant: the last item is the current state.
**Every recorded change is autosaved (BUG-243, 2026-11-17):** `saveState()` also calls `persist()` (debounced, merges
with the object-event saves), because many document changes fire no canvas event (style actions, layer settings, page
setup). `initHistory` (a board's base snapshot) does not autosave; undo / redo persist after the restore.

- Snapshots: `serializeCanvas(canvas, CUSTOM_PROPS)` (`lib/serialization.ts`), the same serializer as autosave, board
  save, page capture and the mode-switch snapshot. It keeps every custom prop, writes a text box being typed in with
  its real (unlocked) props, and drops the canvas-level `backgroundColor` duplicate, so serialize → load → serialize
  is identical (otherwise every undo after a restore recorded a phantom step and wiped redo).
- What records a step: `registerHistoryEvents` (object added / removed / modified, text editing exited), wired by
  `registerCanvasEvents`; store actions calling `saveState()`; selection changes (dedupe skips no-ops).
  Helpers (`excludeFromExport`, `_isHelper`) and anything during a restore or a page load are ignored.
- `saveState(immediate?)` debounces 150 ms → `commit()`: skip if no canvas, restoring, paused or loading a page;
  stringify; skip if equal to top; push; clear redo; cap at `MAX_HISTORY + 1` (21).
- `undo()` / `redo()` are queued (fast ⌘Z ⌘Z ⌘Z all apply). Each first ends an editing session (node editing is
  cancelled, shape text committed, canvas text typing finished), then `undo` flushes a pending change, moves the top
  to redo and restores the previous snapshot; `redo` does the reverse.
- `restore(json)`: `_isRestoring = true`, `await loadFromJSON`, discard selection, `clearToolbar`, `persist()`.
  When the load fails the canvas is unchanged, so the stacks go back too (BUG-154).
- **Photos are stored once (BUG-155):** a snapshot is written with `snapshotAssets.stringify`, which replaces
  every `data:` URL of 2048 characters or more with a token, and read with `snapshotAssets.parse`. The pool lives
  in the undo slice's closure and is shared by every page. Never `JSON.parse` a snapshot string yourself.
- **New board** calls `initHistory()`, so the empty board is the base snapshot (BUG-156).
- **Per page (Q7):** see STATE.md §10. Undo can never load another page.
- Keyboard: ⌘Z / ⌘⇧Z (Ctrl on Windows) through the command registry; also from a number field with nothing
  half-typed (`data-history-passthrough`) and from canvas text typing (Fabric's `data-fabric="textarea"`), which
  are blurred / finished first. Top bar Undo / Redo buttons follow `canUndo` / `canRedo`.
- Animation keeps its own `past/future` (`animUndo` / `animRedo`, 100 entries, coalesced within 800 ms).

## Zoom / pan

One geometry owner per board (decision Q2, BUG-007 fixed 2026-11-07); `src/store/__tests__/geometryOwner.test.ts` and
`e2e/geometry.spec.ts` guard it.

| Board                     | Canvas size                                                                       | Viewport                                                                                              | Zoom                                                                                                                        | Pan                                                                              |
| ------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Design** (fixed page)   | `CanvasBoard` only: logical size = page px (`selectedPreset`); the pixel buffer = the part of the board in view | always identity                                                                                       | Page `setZoom` changes `zoom` state only; CanvasBoard redraws (footer, toolbar, Ctrl / ⌘ + wheel or pinch, UI `actualSize`) | the wheel scrolls the board natively (`[data-board-scroll]`); Hand tool drags it |
| **Whiteboard** (infinite) | `CanvasBoard` only: canvas = host size                                            | Page slice only: `setZoom(z, point)` (`zoomToPoint`), `zoomToRect(rect)`, `applyPageSize` (reset 1:1) | same actions; `zoom` always equals the viewport zoom (BUG-025); Ctrl / ⌘ + wheel or pinch zooms at the pointer              | wheel / trackpad `relativePan` (Shift + wheel sideways), Hand tool drag          |

**Fit (2026-11-17, `lib/canvas/pageFit.ts`):** CanvasBoard's fit scale = the page plus `extent` page px on every side
(bleed + slug frames when Show guides is on, crop marks when shown: `pageFrameExtent`, `lib/document/printMarks.ts`)
fitting the board minus a 16 px gap (8 px on phones); fit never enlarges past 100 %. Fit width (Page `fitToWidth`) uses
the same formula by width. **Opening a page** (the board measured, a page size change, a page switch: Page
`applyPageSize`, triggered by `useOpenPageView` in hooks/board): portrait pages open at `openZoom` = 1.3 × the fit,
capped at Fit width, scrolled to the top, so a tall page looks long; Fit to screen (zoom 1) shows the whole page. The
stage leaves the same room so the frames scroll into view; it is floored
(`fitStage`: a rounded page + frames never passes the view by a fraction of a px) and the board keeps a stable
scrollbar gutter, so a scrollbar appearing (classic scrollbars, Windows / Linux) cannot change the width the fit used
and start a fit ↔ scrollbar loop (found by the fate-reviewer; not reproducible with overlay scrollbars). `PageFrame` (SVG in the
stage, `pointer-events: none`) draws the frames and marks OUTSIDE the page.

**First paint after a refresh (BUG-291, 2026-12-02):** the page is painted once, at its own size. The rulers have their
CSS size in the markup (an unsized `<canvas>` is 300 px wide and narrowed the board while it was measured), the board is
measured in a layout effect, and the stage stays at `opacity-0` with blank rulers until Page `pageOpened`
(`hooks/board/usePageShown`): the saved page size arrives after an async read, and until then `selectedPreset` is the
default. The hidden page still takes input (BUG-187). It shows after 3 s at the latest, also when the read hangs.

**Board window: pasteboard + deep zoom (BUG-221, BUG-234; Q2 amended 2026-11-16 and 2026-12-02):** zoom is 2 % … 6400 %
on both boards. Design: the canvas stays the page (logical W × H, identity viewport), but its pixel buffer is always a
**window**: the part of the board in view, page and grey pasteboard, + 96 CSS px, at screen density
(`lib/canvas/deepZoom.ts` `visibleWindow` / `applyWindow`, called by `hooks/board/useDesignCanvasSize`). The window's
origin is in page px and can be negative; the Fabric wrapper sits at it inside the artboard (which must not clip), both
contexts draw under a translated base transform, and `_getPointerImpl` adds the origin back to pointer events. So
shapes past the page edge are drawn in full colour, selected, dragged and drawn like any other; the page edge is a line
above the canvas. A scroll that stays inside the drawn window (`windowCovers`) needs no redraw; a longer one re-places
it. The canvas background fills only the page.

- **Stage:** the pasteboard is 0.5 × the page's longer side on every side (`stageMargin`, `lib/canvas/pageFit.ts`), so
  the board scrolls past the page at any zoom. `useKeepBoardView` keeps the middle of the view on a zoom or a resize;
  Page `showPage` scrolls to the page (opening, Fit to screen, Fit width sideways). Never assume scroll 0 = the page.
- **Fabric patches** (same file): `clearContext` and `calcViewportBoundaries` use the window on the board's own
  contexts (exports and Fabric's pixel test keep the page); `drawControls` keeps the offset when Fabric resets the
  transform; the hidden textarea and the cursor of a text in a clipped group get it too (BUG-227); while Fabric turns
  retina off for an export (`toCanvasElement`), `getRetinaScaling()` returns 1 and culling is by the page.
- **Rules for code:** map the canvas to the screen with `canvasClientRect(canvas)` (the whole page on screen),
  `sceneToClient` / `clientToScene` or `canvasPxPerCss(canvas)`, never the element's box; painters that reset the
  transform use `baseTransform(canvas)`; clear with `canvas.clearContext(ctx)`, never `clearRect(0, 0, width, height)`.

Export, thumbnails and `toCanvasElement` render their own canvas: only the page. Objects too big for Fabric's cache at
the current zoom draw directly (`crispCache`), on both boards.

The page size has **one source**, `selectedPreset` (Canvas slice). `setSelectedPreset` is a document change: one undo
step (snapshots carry the page size under `fateboardPage`), autosaved, and stored per page (`Page.preset`, BUG-109).
`applyPageSize` never writes the canvas in design; it resets `zoom` and mirrors `pageWidth` / `pageHeight`.
Templates set the page size and put their content on the page: no artboard rect, clip path or own viewport (BUG-139).
Only temporary writers remain: PNG / video export set an identity viewport and restore it afterwards.
**Wheel / trackpad (2026-11-11)**, one action, `wheelNavigate(e)` (Canvas slice), registered as `mouse:wheel` for every
tool and, in design, on the board's scroll container for the grey area (CanvasBoard; the canvas handler stops the event so
it never runs twice). Whiteboard: scroll pans, Shift + wheel pans sideways, Ctrl / ⌘ + wheel (a trackpad pinch arrives
as Ctrl + wheel) zooms at the pointer. Design: Ctrl / ⌘ + wheel zooms the page instead of the browser; a plain wheel is
left to the browser. Line-based deltas (Firefox) count 16 px a line; pinch deltas (< 50) zoom at a stronger rate.

**Touch (2026-11-14, BUG-211):** `lib/canvas/touchGestures.ts` (no store / Fabric import), wired by
`hooks/useTouchGestures.ts` from CanvasBoard on the board root (design: the scroll container; whiteboard: the host), in
the capture phase so it sees every touch before Fabric. Fabric 7 follows one finger: a second finger re-runs its
mouse-down (the brush restarts), touch never fires click / `dblclick`, and there is no pinch. Rules:
one finger on the canvas is held until it moves past 8 px, lifts (a tap) or holds still (120 ms with a drawing tool,
`PINCH_WINDOW_MS`; 500 ms with Select, which opens the context menu); then it goes to Fabric
(`canvas._onTouchStart` + the missed moves through `_onMouseMove`). A second finger inside that window is a gesture and
Fabric never sees the first: pinch → Page `pinchZoom(factor, clientX, clientY)` (→ `setZoom`, the one zoom path;
design re-scrolls so the point under the fingers stays put), two-finger move → Page `panBy(dx, dy)` (design scrolls the
board, whiteboard `relativePan`). Once Fabric owns a finger, extra fingers are swallowed; when that finger lifts (or is cancelled) while others stay down, its
interaction is ended at once with `canvas._onTouchEnd` and a no-finger-down touchend (Fabric waits for every finger and has no
`touchcancel` listener, BUG-213). Long press with Select =
a synthetic `contextmenu` on the canvas (same handler as right-click); two taps (< 300 ms, < 24 px) = a synthetic
`dblclick`. Hand tool: one finger pans. A pen (`pointerType` / iOS `touchType: 'stylus'`) goes to Fabric at once, also over a resting palm (the palm was never
forwarded); with the Hand tool it pans;
fingers are ignored while it is down, and after a pen was used one finger pans with the drawing tools. One finger on the
pasteboard behaves like one on the page (the canvas covers it, BUG-234); two fingers scroll. `usePreventPageZoom` (Editor page) stops iOS
`gesture*` events and overscroll; the editor root is `touch-pan-x touch-pan-y` so a pinch never zooms the page.

**Size of new objects (2026-11-11):** `lib/canvas/creationScale.ts`. Base sizes (shape catalog, Text panel presets,
text-in-shape 18 px, stroke 2 px, pictures 400 px on the longer side) are a whiteboard at 100 %. Design: × the page's
shorter side / 600 (1920 × 1080 → 1.8, like Canva sizing by page); whiteboard: × 1 / viewport zoom (same on-screen
size at any zoom, like FigJam). Explicit sizes are kept; pictures are never enlarged. New objects land at
`getVpCenter()` (page centre in design).

Coordinates: in design mode the CSS size is smaller than the backstore. Pointer maths must multiply CSS px by
`canvas.getWidth() / upperCanvasEl.getBoundingClientRect().width` (`getCssToCanvasScale`). `calcOffset()` is
refreshed on pointerdown/scroll/resize because cached offsets go stale.

## Page layers (compositor, 2026-11-17)

`lib/canvas/layerCompositor.ts`, installed by `bindPageLayers`, patches four **instance** methods of the editor canvas
(the prototype is untouched; uninstall restores them): `_renderObjects` (draw by layer: the plan from
`lib/canvas/layerPlan.ts`; plain layers draw straight onto the canvas, a layer / folder with opacity, blend or clipped
layers uses one pooled buffer the size of the backstore), `_checkTarget` (objects on hidden / locked layers are not
hit), `_setSVGObjects` (hidden layers left out, opacity / blend as `<g>`; clipping not exported, BUG-231) and a
selection guard (`selection:created/updated`). It keeps `canvas._objects` in layer order (hit testing walks it);
helpers (`excludeFromExport` / `excludeFromLayers` / `_isHelper`) draw above all layers and stay on top of the stack.
Two host hooks (2026-11-17, Document slice): `underlay` (a master page's objects, drawn first in every render
and in SVG, never in the stack, never hit) and `paintOverlay` (margin / column guides, then the timeline's onion
skin and motion paths (Timeline slice, `src/animation/overlay/`), only when drawing the editor's own canvas element,
so never in exports or thumbnails). More canvas-level saved props: `rigPoses` (the rig pose library), `pageSetup`,
`pageRole`, `masterId` (`lib/canvas/canvasProp.ts` accessors), `pageNotes` (note pins, Notes slice, 2026-11-17: drawn
as DOM over the board by `NotePins`, so never in exports; positions from `sceneToClient` in `lib/canvas/deepZoom.ts`,
the same mapping the text / node floats use, recomputed once per frame after a render, and an object walk only when a
note is linked).
One plain layer (every old document) takes Fabric's own path. Exports, thumbnails and video frames go through
`_renderObjects`, so they show layers too.
Two more host hooks (2026-12-04, frame-by-frame animation): `celFilter` (from `lib/canvas/cels.ts`: objects on a cel
layer whose drawing is not exposed at the canvas time are left out of the render, hit testing and SVG; null and free
when the page has no cel layer; the objects are never changed, so saving and undo see them as they are) and
`layerFade` (the light table: a leaf drawn at lower opacity, editor element only). The SVG writer is
`lib/canvas/layerSvg.ts`.

## Performance notes

- Page layers: while an object is dragged (`_currentTransform`), the layers below it are drawn once and copied from a
  cached picture each frame, and the layers above too when none of them blends; only the edited layers redraw (with
  ≥ 20 objects outside them, `CACHE_MIN_OBJECTS`). Connector layers stay live. Each isolated layer costs one
  backstore-size buffer while drawing (pool of 6), see BUG-232 / BUG-233.

- Board window (2026-12-02): the design board redraws when a scroll leaves the drawn window (every ~96 CSS px), at any
  zoom; shorter scrolls are free. The buffer is about the size of the view, whatever the page size or zoom. Objects that skip the cache at high zoom redraw their
  vectors each frame. Stamp strokes cache their dabs per object and render into Fabric's object cache (or an offscreen
  layer clipped to the target canvas); thousands of dabs per stroke are fine, but very long FX strokes with glow cost
  more (`UNKNOWN - verify` at 1,500 stamp strokes).

- Measured 2026-11-09 (1500 mixed objects, M1 Pro GPU): `renderAll` 12 ms; history snapshot + autosave 15-25 ms per
  change; undo 250 ms. Serialization is not the bottleneck; a repaint or per-object DOM is. With the Pages panel open, a
  `toDataURL` thumbnail of the scene costs 125 ms 500 ms after a change (BUG-150).
- Anything that only changes an overlay must not call `requestRenderAll`: that repaints every object. The hover outline
  is painted on the top canvas (`paintHover` in `shapeConnectors`, BUG-148), clears only its own pixels (the text cursor
  shares that canvas) and repaints on `after:render` so it follows the shape.
- The Layers panel mounts only the rows near its viewport (fixed 44 px rows, BUG-147). Per-layer work belongs in
  visible rows only; the row being dragged stays mounted, because removing a drag source cancels the drag.
- Several components use `useStore()` without a selector, so they re-render on any store change, including 60 fps
  `currentTime` updates during playback (BUG-029).
- Layers rebuild on `requestAnimationFrame` after add/remove/modify. Fine, but `buildLayers` walks groups recursively
  and mutates objects.
- `objectCaching: false` is set on new shapes, text and template objects, but the flag is not serialized, so the same
  objects are cached after an undo or reload (BUG-149). Do not enable caching globally: at 1500 objects it gains 4 ms
  per frame on a GPU and loses 310 ms without one.
- Notebook grid paints in `_renderBackground` on every render (off by default since 2026-11-07); snap guides on
  `after:render`. The painters (`lib/canvas/gridPainters.ts`) draw only what is on screen (≤ 1500 lines per axis,
  ≤ 60,000 dots / crosses, else majors only), hide a level below 6 px spacing and fade minor lines in up to 14 px.
- Rulers (BUG-105): the pointer lives in a small pointer store (`createPointerSource` in `Ruler.tsx`), not React
  state. A mouse move re-renders only the two 1 px `RulerMarker`s; ticks redraw only when length / origin / scale /
  unit / theme change. The marker sits at the pointer's viewport x / y because the rulers line up with the viewport.
- Transform row (BUG-106): each X / Y / W / H / R field subscribes to its own `transform[key]`, so a drag re-renders
  only X and Y. Keep it that way: never select the whole `transform` object in a mounted component.
- Design buffer = the board in view + 96 CSS px a side, at `boardDensity` (`lib/canvas/renderRatio.ts`):
  devicePixelRatio, at least 1, at most 8192 px a side; `applyWindow` overrides the canvas's `getRetinaScaling` with
  density × on-screen scale (BUG-108). Export is unaffected (own multiplier).
- Export: `toCanvasElement(scale)` per frame. WebCodecs path applies back-pressure (`encodeQueueSize > 6`).
- Image export / preview (`ExportCanvas`) render the region with `canvas.toCanvasElement(multiplier, region)` and
  draw it into the output canvas; never encode to a data URL in between. Before rendering, `whenImagesReady`
  (`lib/imageReady`) waits only for source `<img>` elements still downloading: a filtered image draws from a
  `<canvas>` (no `complete` / `load`), which hung export (BUG-119).

## Vector PDF (`lib/export/vectorPdf`, 2026-12-03)

Export > PDF, quality "Vector". Each object's own `render` runs against `PdfContext`, the part of a 2D context Fabric's shapes and
texts use, which writes PDF operators; `shouldCache` is switched off for that time, and `render` is redirected for what PDF cannot
show the same way (`drawsAsVector`: shadow, layer blur, clip path, inner shadow, conic / see-through gradients, gradient text,
patterns, brush marks): just that object, or part of a group, becomes a picture at the chosen dpi. Opacity is applied as the board
does it: as a whole where Fabric caches the object, paint by paint where it does not. Letters are drawn large by the browser and
traced once per file (`glyphs.ts`, `isoContour.ts`), so any font works without reading font files; Latin text is written again
invisibly, so it can be searched. Pages whose layers have opacity, blending, clipping or masks become one picture, as in the normal PDF.
New Fabric drawing code must only use what `PdfContext` has, or be refused by `drawsAsVector`.
