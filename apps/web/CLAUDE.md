# fateboard: CLAUDE.md

Browser canvas editor (design pages + whiteboard) built on **Fabric.js 7.1** (code comments still say "v6"), React 19,
TypeScript, Tailwind 4, zustand 5 slices, opendb-store. Static SPA on GitHub Pages (`BrowserRouter` + build-time page per route, see docs ARCHITECTURE "SEO"). Editor route: `/draw`.
Goal: production grade (no known bugs, docs, unit + E2E tests). Details live in `docs/`; this file stays short.

**Layout.** This folder (`apps/web`, package `fateboard`) holds the app, its configs, docs and `.claude/`.
**Open Claude Code and run this app's commands here, in `apps/web`.** The git root two levels up (`fate/`) is a
**pnpm workspace + Turborepo**: root `package.json` (workspace scripts: `pnpm check`, `pnpm build`), the one
`pnpm-lock.yaml`, `pnpm-workspace.yaml` (members, shared tool versions in `catalog`, install and supply-chain
settings), `turbo.json` (task graph + cache), `.husky/` (git hooks, README "Git workflow and hooks"), `.github/`
(one CI/CD pipeline per app; the web one is `web-ci.yml` + `_web-*.yml`, every step runs in `apps/web`), the root
README and the git-ignored `deadcode/`. `apps/desktop` is the separate Electron app (own package and `CLAUDE.md`;
it copies this app's `dist/`, never its source, and nothing here may import Electron). `packages/core`
(`@fateboard/core`) holds pure shared code (import e.g. `@fateboard/core/random`, never a web alias inside it; its
purity test enforces this); `packages/tsconfig` holds the compiler baselines this app extends.

### Commands (from package.json)

| Task | Command | Notes |
|---|---|---|
| Install | `pnpm install` **at the repo root** (CI: `--frozen-lockfile`) | pnpm workspace: one root `pnpm-lock.yaml`; Node 26.13.0 exactly (root `.nvmrc`, `engines`, `engineStrict`); husky installs on the root `prepare`. All versions exact; never add `^`/`~`. Shared tools (TypeScript, ESLint, Prettier, Vitest, Playwright, `@types/node`) are `catalog:`: bump them in the root `pnpm-workspace.yaml`, never here. Add a dependency: `pnpm add <pkg>` in `apps/web` |
| Dev | `pnpm run dev` | Vite dev server |
| Build | `pnpm run build` | `tsc -b && vite build` (pnpm runs no `pre*` scripts; the full `type-check` is its own gate). Needs `VITE_SITE_URL` in `.env` (see `.env.example`); fails without it |
| Build (no type-check) | `pnpm run build:no-check` | `vite build` only; CI uses `pnpm run build` |
| Preview | `pnpm run preview` | serves `dist/` on 0.0.0.0 |
| Lint | `pnpm run lint` | ESLint flat config; `--max-warnings 1` ratchet (Q10): the one warning left is the `any` in `SliceCreator` (`src/store/types.ts`); never raise it |
| Format | `pnpm run format` / `pnpm run format:check` | Prettier, `src/**` |
| Typecheck | `pnpm run type-check` | app + strict island (`tsconfig.strict.json`) + node + e2e configs, must be 0 errors |
| All checks | `pnpm run check` | lint + type-check + format:check |
| Unit tests | `pnpm run test:run` = `pnpm test` (once) · `pnpm run test:watch` · `pnpm run test:changed` (only what uncommitted changes touch) | Vitest, files in parallel; jsdom by default, `// @vitest-environment node` for pure logic; CI shards it (docs/TESTING.md "Speed") |
| Coverage | `pnpm run test:coverage` | HTML at `coverage/index.html`; `pnpm run report` = coverage + E2E (docs/TESTING.md "Health report") |
| E2E | `pnpm run e2e` (report: `pnpm run e2e:report`) | Playwright 1.65.0 (root catalog), Chromium (+ Firefox in CI or with `E2E_FIREFOX=1`); builds `--mode e2e` and runs `e2e/` against `vite preview`. First time: `pnpm exec playwright install chromium` |

## Folder map

```
src/
  main.tsx, App.tsx, app/rootRouter.tsx   entry + routes
  store/index.ts                          ONE zustand store = spread of 30 slice creators (order matters)
  store/slices/                           create<Name>Slice.ts (canvas, pages, undo, layers, animation, …)
  store/brushConfig.ts                    brush presets/engines
  animation/                              keyframe engine + video export (WebCodecs / MediaRecorder)
  character/, scene/                      Character Studio + scenes: pure domains (no React/Fabric/store; board.ts = Fabric edge), docs/CHARACTER_STUDIO.md
  props/                                  Scene Objects (manga props library): pure domain, same rules, docs/PROPS.md
  components/{atoms,molecules,organisms,templates,pages}   atomic design
  components/organisms/board/ui/CanvasBoard.tsx            mounts the Fabric canvas (design/whiteboard)
  components/organisms/editorsidebar/editorsidebar.config.tsx  left panels
  components/config/tabs.config.tsx       right dock tabs
  components/config/toolbars/ui/*Config.tsx  toolbar buttons = keyboard commands
  lib/                                    serialization, storage (`@/lib/storage`: the only persistence layer), units, keyboard (canvasKeysBlocked), canvas (renderRatio), patterns, connectors, gradient tool, utils
  hooks/                                  keyboard shortcuts, shape catalog/factory
  feature/import/                         image/SVG/JSON import
  test/                                   test helpers: fakeCanvas.ts, sliceHarness.ts (not shipped)
  types/                                  global.d.ts only (Fabric shims removed; real Fabric 7 types)
e2e/, public/, index.html                Playwright specs, static assets, HTML entry
docs/                                     all docs: ARCHITECTURE, STATE, CANVAS, COMPONENTS, CONVENTIONS, TESTING, BUGS, ROADMAP, DECISIONS, PLATFORMS, …
scripts/guardrails/                       ratchet checks shared by CI, the guard hook and guardrails.test.ts
Dockerfile, docker/                       self-hosting image (build context: the repo root; ignore: Dockerfile.dockerignore)
```

Dead code was deleted in batch 1. Every file under `src/` is now reachable from `main.tsx` (or is a test/helper); keep it that way.

## Coding conventions (summary; full: docs/CONVENTIONS.md)

Area rules load by themselves when you touch those files (`.claude/rules/`: components + hooks, store, canvas,
tests): selectors, panels, tokens, icons, keys, units, Fabric origins / serialization, slice rules. Always:

- Prettier: 4 spaces, single quotes, width 100, trailing commas. Run `pnpm run format` on touched files.
- Dependencies: exact versions in this `package.json` (`pnpm add <pkg>` here); the one `pnpm-lock.yaml` is at the
  repo root; shared tools are `catalog:` (bump them in the root `pnpm-workspace.yaml`).
  Dead code goes to the git-ignored `../../deadcode/` (same path inside), never into the repo.
- Import the store via `import { useStore } from '@store'`; aliases `@/`, `@components/`, `@lib/`, `@hooks/`.
- One store: new slices go in `combinedSlice` (`src/store/index.ts`) **before** `createAnimationSlice`; keys unique
  across slices (`storeKeys.test.ts`); cross-slice deps listed in `docs/STATE.md`.
- Errors: actions never throw to React; `try/catch` + `console.error('[slice] …')` + return falsy.
- Storage: import `@/lib/storage` only; `opendb-store` and browser storage APIs only inside `src/lib/storage` (guard test).

## Token budget

- Docs are large: read **sections**, not files (`grep -n '^## ' docs/X.md`, then Read with offset / limit). Bugs:
  `grep -n "BUG-0xx" docs/BUGS*.md` (open bugs in BUGS.md, fixed ones in BUGS_ARCHIVE.md). Never read DECISIONS.md
  or BUGS_ARCHIVE.md whole.
- Print summaries, not logs: `pnpm run test:run 2>&1 | grep -E "FAIL|×|Test Files|Tests "`, the same for `check`,
  `build`, `e2e` (`--reporter=line`); rerun only a failing file for its full message. Run E2E for the touched specs;
  the full suite only before a PR.
- Subagents start cold and re-read context: use `fate-reviewer` / `fate-verifier` for multi-area or risky changes
  and always pass them the list of changed files. Never ask an agent to review the whole working tree.
- Commit finished work (on a branch, when the owner asks): a huge uncommitted tree makes every diff and review huge.

## Never do

- Never rename or remove a public slice key/action without asking (see "How we work").
- Never call `canvas.clear()` / `loadFromJSON` outside the canvas/pages slices (bypasses persist lock + history).
- Never add a second zustand store, a second Fabric canvas for the editor, or another serialize-props list.
- Never add helper objects (handles, guides) to the canvas without `excludeFromExport` + layer/snap exclusion flags.
- Never write a new geometry/zoom path: `CanvasBoard` sizes the canvas, the Page slice (`setZoom`, `zoomToRect`) zooms, `selectedPreset` is the page size (BUG-007, docs/CANVAS.md).
- Never use `alert()`, leave `console.log`, or add `any` to store code.
- Never edit `node_modules`, `dist/` (any app) or `.env`. Never re-add a static import from a slice to a module that imports the store (BUG-048).
- Never commit with failing lint, type-check, or tests; never skip hooks (`--no-verify`).
- Never get green by lowering the bar: no raised lint limit / size ceiling, lowered coverage, `.skip` / `.only`, `@ts-ignore`, reasonless `eslint-disable`, or removed store key without the owner (guardrails, docs/AGENT_WORKFLOW.md).

## Definition of done

- [ ] Root cause fixed; related issues listed, not silently fixed.
- [ ] No file over its size ceiling (`fileBudget.test.ts`); new code in focused modules.
- [ ] Failing test written first, now passing (unit/RTL and, for user flows, Playwright).
- [ ] `pnpm run lint` (0 errors), `pnpm run type-check`, `pnpm run test:run`, `pnpm run build` all pass.
- [ ] Matching `docs/` file updated; bug marked `fixed (<ref>)` and moved to `docs/BUGS_ARCHIVE.md`; decisions logged in `docs/DECISIONS.md`.
- [ ] Manually checked in `pnpm run dev` for UI changes (state what you checked).
- [ ] Final report lists files changed.

## Docs

- [Commands](../../COMMANDS.md): every command in the repo with what it does (root, apps, tests, deps, git, CI, skills)
- [Architecture](docs/ARCHITECTURE.md): layers, data flow, canvas ownership, save/load
- [State](docs/STATE.md): every slice, key collisions
- [Canvas](docs/CANVAS.md): Fabric lifecycle, events, serialization, history, zoom/pan, perf
- [Components](docs/COMPONENTS.md): panels, props, slices used, dead code
- [Conventions](docs/CONVENTIONS.md): naming, TS, errors, how to add a slice/panel/tool
- [Testing](docs/TESTING.md): strategy, mocking Fabric, coverage, Playwright plan
- [Bugs](docs/BUGS.md): open bugs + highest ID (`BUG-0xx`); fixed ones in [BUGS_ARCHIVE.md](docs/BUGS_ARCHIVE.md)
- [Roadmap](docs/ROADMAP.md): milestones + features with blocking bugs
- [Decisions](docs/DECISIONS.md): inferred ADRs + open questions (Q1–Q12)
- [Production readiness](docs/PRODUCTION_READINESS.md): verdict, scorecard, what is left (P0 / P1 / P2)
- [Code review](docs/CODE_REVIEW.md): findings R-01…R-09, refactor roadmap, guardrails
- [Agent workflow](docs/AGENT_WORKFLOW.md): skills `fate-task` / `fate-review` / `fate-refactor` / `fate-readiness` / `fate-new-slice` / `fate-seo` / `fate-perf` / `fate-ship` / `fate-character`, agents `fate-reviewer` / `fate-architect` / `fate-verifier` / `fate-debugger` / `fate-character-inspector`; hooks (guard, format + lint per edit, type-check + related tests at the end of a turn) and path-scoped rules in `.claude/`
- [Agent guide](docs/AGENT_GUIDE.md): how to use every skill, agent, hook and built-in command, with example prompts
- [Platforms](docs/PLATFORMS.md): plan for PWA, browser extension (WXT), desktop + mobile (Tauri 2), platform adapters, Claude / MCP; phases + working rules (section 12), owner questions Q14–Q18
- [Desktop](docs/DESKTOP.md): Electron now, Tauri 2 later; Windows / macOS / Linux app plan (expands PLATFORMS Phase 3): phases D0–D8, security, performance budgets, tests, signed releases + updates, download page + version history, enterprise, agent flow
- [Backend](docs/BACKEND.md): local-first backend plan (Supabase + Hono API: accounts, sync, sharing, AI proxy, remote MCP), data model, API, rules (section 12)
- [Limitations](docs/LIMITATIONS.md): browser version vs a native C++ editor (canvas size, zoom, memory, colour, input, files), with this app's real limits
- [Design](docs/DESIGN.md): brand tokens (colors from the logo), text styles, radius, contrast rules, dark mode, panel rules
- [Scene Objects](docs/PROPS.md): manga props library: decisions, contracts, phases and their status (§9: props in the Scene Studio)
- [Library and clipboard](docs/LIBRARY.md): owner plan for props in scenes (L1 done), the automatic clipboard and the Library panel (L2–L4)
- [Performance audit](docs/PERFORMANCE_AUDIT.md): runtime checklist (30 items: memory, undo, rendering, layers, storage, workers, cleanup), status per item, ranked fixes P1–P12; rule `.claude/rules/runtime-performance.md`

## How we work

- **Use the repo's agent workflow** (docs/AGENT_WORKFLOW.md): skill `fate-task` for any change, `fate-refactor` for
  splitting files, `fate-reviewer` / `fate-verifier` agents (given the changed files) for multi-area or risky work.
- **One task per session.** Start by restating the task, reading the relevant `docs/` sections, then **plan first**
  (files to touch, tests to add, risks). Wait for approval if the plan touches a public slice API or a decision in Q1–Q12.
- **Root-cause fixes only.** No symptom patches. If you find related issues, list them in the report (and add them to
  `docs/BUGS.md` as `open`). Do not silently fix them.
- **Every fix or feature ships with tests and doc updates:** a test that failed before and passes after, the matching
  `docs/` file updated, and the bug marked fixed in `docs/BUGS.md`.
- **Minimal, reviewable changes.** Smallest diff that solves the task; no drive-by refactors or reformatting of
  untouched code. End every session with the list of files changed and the commands you ran with their results.
- **Never rename public slice APIs without asking** (store keys/actions used by components or other slices).
- **Platform work** (PWA, extension, desktop, mobile, AI, MCP) follows docs/PLATFORMS.md (backend: docs/BACKEND.md): phases in order, shell APIs only behind `src/platform/`, rules in its section 12.
- If something is unknown, write `UNKNOWN - verify` rather than guessing.
