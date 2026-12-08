# Roadmap

Ordered by **dependency first, then priority**. Each feature lists the bugs that must be fixed before (blocking)
and decisions it needs ([DECISIONS.md](DECISIONS.md)). "Exists" means code is already in the repo.

Features you named: animation + video export, snap/grid, templates, shapes ("etc."). Items marked _(proposed)_ are
my suggestions to confirm, not requests from you.

## M0: Foundation (no user-visible features)

Goal: make every later change safe to ship.

| #   | Work                                                                                                      | Fixes                                                | Needs                            |
| --- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------- |
| 0.1 | Real type-check in CI (`tsc -p tsconfig.app.json --noEmit`), CI runs type-check + tests + build           | BUG-012, BUG-044                                     | Q8 (dead files break type-check) |
| 0.2 | Delete dead code + unused deps                                                                            | BUG-031, BUG-032                                     | Q8                               |
| 0.3 | Test harness (fake canvas, `makeStore`, canvas mock), Playwright smoke                                    | none                                                 | Q9                               |
| 0.4 | Store collision guard + rename colliding keys (**done** 2026-11-07, BUG-017 left)                         | BUG-001, BUG-002, BUG-017, BUG-019, BUG-020, BUG-023 | Q1 ✅                            |
| 0.5 | Single serialization contract (`CUSTOM_PROPS`, `serializeCanvas`, `loadCanvas`), await all `loadFromJSON` | BUG-003, BUG-014                                     | none                             |
| 0.6 | Remove Fabric `any` shims; explicit origins                                                               | BUG-013, BUG-008 (part)                              | Q4, Q10                          |

## M1: Data integrity (users stop losing work)

| #   | Work                                                                                   | Fixes                                                                                            | Blocked by | Needs  |
| --- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------- | ------ |
| 1.1 | Undo/redo correct: register history events, per-page stacks, pause during loads        | BUG-005, BUG-006, BUG-034                                                                        | 0.4, 0.5   | Q7     |
| 1.2 | Destructive actions safe (Ctrl+O, New board, Apply template, Clear page)               | BUG-040, BUG-009 (**done** 2026-11-07: template = one undo step + Undo toast)                    | 1.1        | Q11 ✅ |
| 1.3 | Project persistence: pages + meta in one versioned document, migration from `drawJson` | BUG-004 (**done** 2026-11-07, IndexedDB), BUG-036 (**done** 2026-11-08: `lib/storage/localList`) | 0.5        | Q5 ✅  |
| 1.4 | Mount/restore race fixed                                                               | BUG-016                                                                                          | 1.3        | none   |

## M2: One canvas geometry model

| #   | Work                                                                                           | Fixes                     | Blocked by | Needs  |
| --- | ---------------------------------------------------------------------------------------------- | ------------------------- | ---------- | ------ |
| 2.1 | Single viewport/geometry owner; page/template/zoom call it (**done** 2026-11-07; BUG-022 left) | BUG-007, BUG-022, BUG-025 | M1         | Q2, Q3 |
| 2.2 | Mode model (design/whiteboard) wired end-to-end                                                | BUG-015                   | 2.1        | Q3     |

## Features (after M0-M2)

### F1. Shapes (exists: catalog, text-in-shape, connectors, custom shapes, boolean ops)

Priority: high (core editing). Remaining work: connectors and text shapes survive undo/pages/reload; custom shapes
move into the project/storage module; Text panel actually edits text (BUG-041); origin selector works (BUG-042);
shape stroke vs text stroke separated (BUG-020).
**Done 2026-11-12:** 3D category (cube, box, cylinder, cone, sphere, pyramid, prism, hexagonal prism, torus) as plain
catalog paths (silhouette + visible edges in one path), so no new object type.
**Blocking bugs:** none open (all fixed by 2026-11-09, see BUGS.md). **Depends on:** M0, M1.1.

### F2. Snap & grid (exists: `createNotebookSlice` grid + object snapping + guides; settings has separate `snapToGrid`/`gridSize`; whiteboard has a CSS dot grid)

Priority: high (cheap once geometry is fixed). Work: one source of truth for grid size/snap (settings ↔ notebook),
one grid renderer per mode, snap respects page bounds in design mode, keyboard toggles documented, grid never exported.
**Done 2026-11-12:** grid styles (graph, squares, dashed, dots, crosses, isometric, ruled) and size, saved per mode in
Settings (the single source), chosen from the top-bar Grid options popover; snap follows the shown lattice (per axis).
**Blocking bugs:** none open (all fixed by 2026-11-09, see BUGS.md). **Depends on:** M0.4, M2.1.

### F3. Templates (exists: gallery, favourites, save-as-template, apply onto artboard)

Priority: medium-high. Work: apply into a **new page** (or undoable), artboard = page geometry (no separate
VPT/clipPath model), template content positioned with explicit origins, saved templates persisted with the project
store, template thumbnails.
**Blocking bugs:** none open (all fixed by 2026-11-09, see BUGS.md). **Depends on:** M1.2, M1.3, M2.1. **Decisions:** Q2, Q3.

### F4. Animation + video export (exists: keyframes, presets, curves, auto-key, playback, MP4 via WebCodecs, WebM/MP4 realtime fallback, PNG still)

Priority: high (headline feature), but it has the most blockers. Work, in order:

1. ~~Persist animation data per page in the project document; serialize `animId` (BUG-010).~~ Done 2026-11-07.
2. ~~Never save animated values: capture/persist from rest state; refresh rest on edits (BUG-011).~~ Done 2026-11-07
   (left: multi-selection rest refresh BUG-142, playhead after canvas undo BUG-140, keyframe history per page BUG-141).
3. Separate history + clipboard + shortcuts from the canvas (BUG-001, BUG-017, BUG-018).
4. Export the page rect regardless of zoom/pan; output size presets (1080p/4K/square/vertical) (BUG-026).
5. Multi-page export as scenes _(proposed, Q12)_; audio track _(proposed; not in code today)_.
6. Performance: selectors instead of `useStore()` so playback does not re-render the editor (BUG-029).
7. ~~Timeline as a dock under the board (owner request), onion skin, motion paths (from the owner's "Anime Studio"
   brief).~~ Done 2026-11-17 (`TimelineDock`, Timeline slice, `src/animation/overlay/`; BUG-185 fixed with it).
8. _(proposed, from the brief; one plan + owner decisions each, in this order)_:
   a. ~~**Audio track**~~ Done 2026-12-01 (`createAudioSlice`, `animation/audio/`, `AudioLanes`): sound files and
   microphone recordings at the playhead, waveform, drag in time, volume / mute, played with the timeline (follows
   the animation clock), saved with the page's animation (15 MB a file, 40 MB a page), mixed into MP4 (WebCodecs
   AAC or Opus) and realtime WebM / MP4. Not done: solo, trim handles, the audio clock as master. Original plan:
   **Audio track** (music / SFX / recorded or uploaded voice, waveform, volume / mute / solo) with the audio clock
   as the playback master, mixed into the MP4 export (`OfflineAudioContext` + `AudioEncoder`; mp4-muxer already takes
   audio). Owner (2026-11-17): clips are stored in the project with their page (size-capped).
   b. ~~**Scenes** + **Camera**~~ Done 2026-12-01: Export > Pages = All pages (cut / fade / slide) writes one MP4 of
   every page in order with each page's animation, camera and sound (`animation/exportScenes.ts`, the shared
   `mp4Encoder.ts`); the camera move per page (still, zoom in / out, pans, shake; `animation/camera.ts`, canvas
   prop `cameraMove`, Export > Camera) applies to every video export, never to the board. Not done: a camera frame
   drawn on the board, keyframed camera. Original plan: **Scenes** = pages played in order with transitions (cut / fade / slide), one video for a multi-page project (Q12
   proposed). **Camera** track (zoom / pan / shake keyframes, close-up / wide presets) on the same engine. Owner
   (2026-11-17): a camera frame drawn on the board; only the export follows it (the board's zoom is untouched).
   c. **Text-to-speech + lip sync**: a `TTSProvider` interface (Web Speech previews only: it gives no audio for export;
   a server or WASM provider for export), phoneme → viseme keyframes. Needs a mouth to drive, so after (e).
   d. ~~**GIF export**~~ Done 2026-11-17: in-house GIF89a encoder (`src/animation/gif/`, no dependency): median-cut
   palette from up to 32 frames, optional dither, only the changed box per frame, identical frames merged, a Web
   Worker; 320–800 px wide, 10–25 fps, ≤ 30 s, loop / once, transparent background.
   e. **Character rig and Room builder** from the brief are separate products (SVG rigs, not Fabric; their own
   schema). Owner (2026-11-17): plan them later, with the `fate-architect` agent, in their own session; their JSON
   contracts would be adapted to this app (Fabric 7, React 19, zustand slices), not copied.
9. **Pro animation** _(owner request 2026-12-04: keyframing, tweening, skeletal / rigging, frame-by-frame, onion
   skin and pose-to-pose "like a pro tool"; owner chose this order and both kinds of rig)_. One session each:
   a. ~~**Engine + pose-to-pose**~~ Done 2026-12-04 (Pose slice, `animation/{types,curves,sampling,keyPoses}.ts`,
   `PoseTools`): per-prop key index + binary search (was a filter per prop per frame), easing Auto (smooth through
   keys, no overshoot), cycles after the last key (loop / ping-pong / offset), key roles (key pose / breakdown /
   in-between, drawn apart), stepped blocking preview (board only), Key all animated (Shift+K), breakdown slider (B),
   retime selected keys, insert / remove time. Data: optional fields on `AnimationData` v2 (DECISIONS 2026-12-04).
   b. ~~**Graph editor + curved motion paths**~~ Done 2026-12-04 (Curves slice, `animation/spatial.ts`, `GraphEditor`,
   `MotionPathHandles`): the timeline's Graph view (drag keys and curve handles, per-prop curves `Keyframe.curves`,
   Auto / Linear / Ease / Hold); curved paths (`Keyframe.path` handles, arc-length speed, Smooth / Straight path,
   handles dragged on the board); orient along the path. Rotation past 360° already worked (angles are not wrapped).
   Not done: handles in whiteboard mode (no page overlay there), dragging a path key itself on the board.
   c. ~~**Frame-by-frame (cel) + onion skin v2**~~ Done 2026-12-04 (Cels slice, `lib/canvas/cels.ts`, `CelLanes`,
   `CelTools`): a leaf layer with `cels` is frame by frame; what you draw goes on the drawing at the playhead (one
   is started before the first); the compositor leaves out drawings that are not exposed (board, hit test, SVG,
   every export) without touching objects. Exposure strip in the timeline (click to show, drag / arrows to hold),
   Cels pane (make, new / duplicate / delete, previous / next, on 1s…4s, apply to all). Onion skin v2: drawings
   ghost, up to 5 a side, every few frames or keys and drawings, outlines only, own colours; light table fades the
   other layers. Not done: drawings in whiteboard mode keep working but have no page overlay extras; cel layers
   never merge (Merge down / Flatten leave them); moving an object to a cel layer by the Layers panel keeps it on
   every drawing.
   d. ~~**Cut-out rigging of board objects**~~ Done 2026-12-04 (Rig slice, `animation/rig/`, `RigTools`,
   `RigOverlay`): an object hangs from another (Pose › Rig › Hangs from) at a joint (pivot) and is bound to its
   parent's rest; playback swings it on its parent's motion (forward kinematics after the tracks, every export
   too), rotating a bone turns it about its joint, the bones under a dragged one follow. Auto-key on: dragging a
   hanging part bends its parent and grandparent to reach (two-bone IK; a pinned bone stays, leaving a one-bone
   aim) and keys every bone it turned; off: the part is re-attached where it was left. Bones and joints drawn over
   the board, the selected joint dragged or nudged. Pose library on the page: save the turns shown, key them at the
   playhead or mirrored (left / right by name). Onion skin ghosts bones on their parent's swing; copies of bones
   get their own ids. BUG-011 rest rule kept (tests). Not done: a bone's own motion path (it moves by its joint);
   a multi-selection drag poses nothing until released; rest edits in the property panel of a posed part are lost.
   e. ~~**Character skeleton keyframing**~~ Done 2026-12-05 (CharacterKeys slice, `character/rig/{poseTrack,
   limbDrag}.ts`, `render/poseHandles.ts`, `StudioJointEditor`, `PoseHandles`, `StudioPoseKeys`): Joints in the Poses
   tab (inside the limits), drag handles on hands and feet, pins; Animate > Pose keys keys whole poses (key /
   breakdown / in-between, phase (a) easings, breakdown slider, stepped preview), placed as clip recipe `keys` through
   the `scene/clips` pipeline, so saving, reload and export work (docs/CHARACTER_STUDIO.md §4 "Pose keys").
   **Blocking bugs:** none open (all fixed by 2026-11-09, see BUGS.md). Open, minor: BUG-183, BUG-184, BUG-248 … BUG-251.
   **Depends on:** M0, M1, M2.1. **Decisions:** Q1, Q5, Q7, Q12.

### F5. Layers polish (exists)

Linked clones survive save/undo (BUG-027), `hasSelection`/menu states (BUG-033), align-to-canvas respects the page
rect and pan. **Depends on:** M0.5, M2.1.

### F6. Export & sharing (exists: Export tab PNG/JPEG/SVG/JSON with crop; `saveBoard`; per-page PNG; local-only share)

Work: one export pipeline that uses page geometry; decide Share (Q6).
**Done 2026-12-01:** Export > PDF (print): all pages or this one, 96 / 150 / 300 dpi, JPEG or lossless, bleed
(TrimBox / BleedBox) and crop marks, written in-house (`lib/export/pdf.ts` multi-page, `lib/export/printPage.ts`,
`PdfExportSection`); pages are shown one by one while it renders, then the open page returns. Raster pages
(vector PDF: done 2026-12-03, `lib/export/vectorPdf`). **Blocking bugs:** none open (all fixed by 2026-11-09, see BUGS.md).

### F7. Brush quality (exists: 102 brushes in 17 categories, eraser, symmetry, paint tools; lightning `jag` 2026-11-17)

Single writer for `freeDrawingBrush`; brush state separated from text/style state.
**Done 2026-11-16:** stamp brush engine (`lib/brushes/stamp`) with 66 library brushes (sketching, inking, manga,
painting, watercolor, airbrush, texture, spray, fire, smoke, sparkle, nature, calligraphy) and per-brush settings;
Spray (Shift + B), Paint bucket (G), Lasso (L), Geometry (D: Drafter, Scale, Set square, Protractor, Compass; 2026-11-28); symmetry modes (any axis, radial, point, kaleidoscope; 2026-11-28 Symmetry Pro: glide, spiral, wallpaper, Mirror Chain, sources page / selection / object / pins, ghosts, variation, presets, dice) and
Reflect selection; layer blur (BUG-220); colour wheel; zoom to 6400 % with sharp deep zoom (BUG-221); icon audit
(BUG-208). **2026-11-17:** Copy spray (Shift + S, Illustrator's Symbol Sprayer): spray copies of the selection along a
drag, one group per drag. **2026-11-27:** one Spray tool with modes (Paint, Mist, Splatter, Copy); Copy spray
is its Copy mode (Shift + S removed). Limits vs native editors: docs/LIMITATIONS.md.
**Done 2026-12-01:** pen tilt → size and "Turn with the pen" (barrel rotation, else azimuth) for stamp brushes
(`penInput` tilt / angle, strokes keep `stampOrient`); brush overrides and tool options saved (BUG-222).
**Next:** paint mixing / smudge (needs a raster layer type), per-action undo for tools (BUG-223); Copy spray: symmetry while spraying, shared photos in saved files (BUG-239).
**Blocking bugs:** none open.

### F9. Manga kit _(owner request 2026-11-17, phase 2)_

**Done 2026-11-17 (first version):** 12 panel layouts, split, frames + clipped Art layer (`createComicSlice`), 6 manga
balloons (text shapes), screentones (dots, lines, cross-hatch, noise), focus / speed lines, bursts (left rail Comic).
**Done 2026-12-01 (v2):** slanted cuts (Cut angle + split: polygon frames + twins, `store/comicSlant.ts`,
`splitPolygon`), draggable tails on the speech / box balloons (`lib/comic/balloonTail.ts`, a handle at the tip,
`store/comicBalloonTail.ts`), vertical text (Manga text > Vertical: columns right to left, vertical punctuation,
typed horizontally, `lib/text/verticalText.ts`), gradient tones (Screentones > Gradient + direction,
`gradientToneTile`). **Next:** BUG-236; vertical text with Latin runs turned sideways.

### F10. Document tools _(owner request 2026-11-17, phase 3; next session)_

**Done 2026-11-17 (first version):** margins / columns / bleed / guides, facing pages, master pages, page numbers
(`createDocumentSlice`, Pages panel > Page setup). **2026-11-17 (2):** slug, crop marks (board + export), bleed / slug
frames around the page (`PageFrame`), thin page edge, neutral grey pasteboard, guides on by default, tighter fit
(16 px gap) + Fit width. **(3):** one entry per page format (A4 orientation bug), manga / comic (with bleed + safe
area), webtoon, digital art and paper sizes; portrait pages open 1.3 × taller than the board. Next: BUG-242.
**Next:** linked (threaded) text frames, baseline grid, spreads on the board, BUG-235 / BUG-237. Adds store
state; plan first.

### F11. Layer system _(owner request 2026-11-17, phase 4)_

**Done 2026-11-17 (first version):** real page layers + folders holding objects, whole-layer opacity / blend, clip to
layer below, reference layer (bucket), merge down / flatten, drag cache (`createPageLayersSlice`, `lib/canvas/layerCompositor`).
**Done 2026-12-01 (v2):** per-layer thumbnails (`LayerThumb`), layer masks (Layer settings > Paint mask: strokes
drawn then hide the layer, red tint while painting, Delete mask; `layerMask`), lock transparency (`alphaLock`: new
strokes `source-atop`), both drawn through an isolated layer buffer (`lib/canvas/layerIsolate.ts`).
**Next:** SVG clipping and masks in SVG export (BUG-231), object rows filtered by layer.

### F10. Character Studio _(owner request 2026-11-18)_

Rigged manga / webtoon characters made in a studio and placed on pages. Spec, contracts and phases:
[CHARACTER_STUDIO.md](CHARACTER_STUDIO.md) (the owner's brief, rewritten for this repo).

1. ~~Phase 1, foundation~~ Done 2026-11-18: 24-joint skeleton (proportions from age and body), FK, two-bone IK, joint
   limits, mirror, blend, pose → keyframes, foot contact on any body; 2.5D renderer (any yaw / pitch, shots, view bins,
   cartoon style); body sliders, skin, 4 hair styles, clothes per segment; 45 poses; 12 recipes; studio UI; library +
   draft in IndexedDB; place / update on the page.
2. Phase 2, face and styles (eye layers, emotions, visemes, 5 styles, 120 poses, rig tracks in the Animation engine).
3. Phase 3, content (hair and garment libraries, 50+ outfits, 100 characters, 250 poses, pair poses).
4. Phase 4, import and story tools. _Ask:_ PSD / PDF dependencies.
5. Phase 5, polish. _Ask:_ pose capture (MediaPipe).

### F8. Performance & a11y hardening _(proposed)_

Selectors everywhere (BUG-029), no full-canvas stringify on selection (BUG-034), incremental history, accessible
names on toolbar buttons (BUG-043), remove `console.log` (BUG-037).

## Suggested sequence

`M0 → M1 → M2 → F2 (snap/grid) → F1 (shapes) → F3 (templates) → F4 (animation/export) → F5/F6/F7 → F8`

Snap/grid comes before shapes and templates because it is small once M2 lands and makes both easier to verify.
Animation is last of the named features because it depends on persistence, history and geometry all being right.

## Next (2026-12-01): owner order, no backend

Owner (2026-12-01): work the "what next" plan **without the backend** (and without the AI features that need its
proxy), one task at a time by priority; **all functionality first, then unit + E2E tests for everything**. Owner
answers the same day: dependencies `@fontsource/*`, `vite-plugin-pwa`, `@modelcontextprotocol/sdk` (desktop) allowed;
persistent-storage and microphone prompts allowed; Q17 = **zip container** (in-house, `CompressionStream`); one commit
per feature on `feat/next-plan`, no push. Status: ✅ done (with unit + E2E tests since task 18) · ⏳ in progress · ⬜ not started.

| #   | Task                                                                                  | Status |
| --- | ------------------------------------------------------------------------------------- | ------ |
| 1   | Storage safety: BUG-174 (ask to keep storage), BUG-187 (startup race)                  | ✅     |
| 2   | Video size presets (1080p, 4K, square, vertical 9:16) (F4.4)                           | ✅     |
| 3   | Self-hosted fonts + PWA (offline, install, open `.fateboard`, update toast) (PLATFORMS P1) | ✅  |
| 4   | Local error log (no remote service: kept in the browser, downloadable from Settings)   | ✅     |
| 5   | Library + automatic clipboard (LIBRARY.md L2–L4)                                       | ✅     |
| 6   | PDF export (multi-page, bleed + crop marks) (F6)                                       | ✅     |
| 7   | File format v1: `.fateboard` zip container + version upgrades (Q17, P10)               | ✅     |
| 8   | Manga kit v2: vertical text, draggable balloon tails, slanted panel cuts, gradient tones (F9) | ✅ |
| 9   | Audio track: upload + microphone, waveform, volume / mute, mixed into MP4 (F4 8a)       | ✅     |
| 10  | Saved brush presets + pen tilt / barrel rotation (F7, BUG-222)                         | ✅     |
| 11  | Layers v2: per-layer thumbnails, layer masks, lock transparency (F11)                  | ✅     |
| 12  | Scenes (pages in order with cut / fade / slide) + camera track (F4 8b)                 | ✅     |
| 13  | Desktop D0, D2, D3: `src/platform/` port, native Open / Save / Recent, file association, menus (DESKTOP.md) | ✅ |
| 14  | Diagram spec (`lib/diagramSpec`) + local MCP server in the desktop app (PLATFORMS 10.2, 10.3) | ✅ |
| 15  | WebKit + iPad projects in Playwright, tablet layout (PLATFORMS P0.1, P0.6)              | ✅     |
| 16  | Performance leftovers P5, P7, P8 (PERFORMANCE_AUDIT.md)                                | ✅     |
| 17  | i18n: strings out of components, Japanese first (**partial**, owner 2026-12-03: Japanese covers the left rail, the dock tab names and close buttons, most of Settings and the "open in another tab" dialog; the rest of the editor is English; guard `i18nCoverage.test.ts`) | ⏳     |
| 18  | **Tests for 1–17** (unit + E2E), then the full suite green                             | ✅     |

Not in this batch: backend (BACKEND.md), in-app AI (needs the AI proxy), signed desktop releases (needs certificates),
browser extension, mobile apps, analytics (remote service), smudge / paint mixing (needs a raster layer type).

## Feature gaps vs professional tools (owner, 2026-12-03: "pick one by one and fix, do it all")

| #   | Gap | Status |
| --- | --- | ------ |
| 1   | Paste outside pictures, drop files on the board | ✅ |
| 2   | Save a page as a template (My templates) | ✅ |
| 3   | Saved macros | ✅ |
| 4   | Arrange diagram, connector labels | ✅ |
| 5   | Image crop | ✅ |
| 6   | Copy / paste style, select similar, export the selection, WebP | ✅ |
| 7   | Core editing: multi-node selection, ruler guides, equal-spacing snap, edit inside a group | ✅ |
| 8   | Text: font upload, text on a path, find and replace, text styles (Styles tab) | ✅ |
| 9   | Several fills / strokes, inner shadow, conic gradient, stroke gradient | ✅ |
| 10  | Shared styles, components with overrides, auto layout | ✅ |
| 11  | Vector PDF, PDF / PSD import (pdfjs-dist + ag-psd, owner yes 2026-12-03) | ✅ |
| 12  | Sharing, live collaboration, SSO, roles, audit log (needs the backend: BACKEND.md; owner 2026-12-03: later) | ⬜ |

## Next (2026-12-05): what is left after PR #61

Owner (2026-12-05): "execute the plan", in this order. Status: ✅ done · ⏳ in progress · ⬜ not started.

| #   | Task | Status |
| --- | ---- | ------ |
| 0   | Clean-up: remove the merged `fate-ci-fix` worktree; carry the Firefox bucket-test fix from `feature/symmetry` (`6d63439`, never on `main`); renumber colliding bug IDs (branch BUG-304 / 305 → BUG-313 / 314, second BUG-235 → BUG-315) | ✅ |
| 1   | Ship `main`: CI passed + GitHub Pages deploy for `c42fb37`; live routes 200 / 404 checked. Left for the owner: re-run Desktop CI's macOS job (no runner), the hand check in "Before the next deploy" | ✅ |
| 2   | Land pro animation phases 1–4 (F4 9a–d) from the `fate-animation` worktree: commit, merge `main`, checks + unit + animation E2E (branch `feat/animation-pro`, pushed; PR to open) | ✅ |
| 3   | Pro animation phase 5: Character Studio skeleton keyframing (F4 9e; branch `feat/character-pose-keys`, on top of 2) | ✅ |
| 4   | Medium bugs BUG-159, BUG-160, BUG-238, BUG-288 + a `fate-perf` pass on the editor route (+66 KB gzip, `store` chunk 208 KB) | ✅ 2026-12-05 / 12-08 (BUG-238: iPad check left; editor route weight: PERFORMANCE_AUDIT P13) |
| 5   | Minor bugs by area: animation (183, 184, 248–251, 284, 302–304, 314; re-check after 9a–d), perf (149, 150, 164, 226, 232, 233, 239), pages / layers / export (231, 235, 236, 237, 240, 242, 245), phones / touch (217, 218, 229, 241, 274, 312), canvas tools (193–195, 198, 203, 207, 223, 225, 230, 244, 278, 293, 315), characters / props (273, 276, 301), tests / a11y / docs / SEO (197, 199, 201, 205, 210, 277, 297, 313) | ⏳ mostly done 2026-12-07 / 12-08; left: BUG-239 (undo and files), 273, 301, 319, and device checks (see BUGS.md) |
| 6   | i18n (task 17 above): measure what is left, then panel by panel with `i18nCoverage.test.ts` widened each time | ⏳ 2026-12-09: Pages, Layers, Fill & Shadow done. Left, rough count by an AST scan: ~3,860 strings in 306 files (largest: Help ~430, site ~330, effects / export ~300, animation ~270, character ~240, toolbars ~190 + their config ~140) |
| 7   | Desktop without certificates: D4 security review; D7 download page + the unsigned parts of D5 (CI matrix, checksums, SBOM) | ⏳ D4 fixes 2026-12-08 (DESKTOP.md §5.6); D5 unsigned part 2026-12-08; D7 not started |

Blocked on the owner: signing certificates (D5 signing, D6 auto-update, D8), the backend (gap 12, in-app AI),
browser extension, mobile apps, smudge / paint mixing (raster layer type). BUG-305 waits on electron-builder + tar 8.
