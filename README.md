# Fateboard

A browser-based canvas editor for designs and whiteboards: shapes with text and connectors, freehand brushes,
layers, multiple pages, templates, image filters, repeat / tiling tools, a path node editor, Character Studio and
scenes, and keyframe animation with MP4 / WebM / GIF export.

Live site: [fateboard.com](https://www.fateboard.com) (the editor is at `/draw`).

> Status: being hardened to production grade. Open bugs: [apps/web/docs/BUGS.md](apps/web/docs/BUGS.md); planned
> work: [apps/web/docs/ROADMAP.md](apps/web/docs/ROADMAP.md).

---

## Contents

Every command with what it does: **[COMMANDS.md](COMMANDS.md)**.

1. [Tech stack](#1-tech-stack)
2. [Repository layout](#2-repository-layout)
3. [Requirements](#3-requirements)
4. [Setup (first time)](#4-setup-first-time)
5. [Run the application](#5-run-the-application)
6. [Tests and quality checks](#6-tests-and-quality-checks)
7. [Build, preview and Docker](#7-build-preview-and-docker)
8. [CI/CD and deployment](#8-cicd-and-deployment)
9. [Git workflow and hooks](#9-git-workflow-and-hooks)
10. [Dead code (`deadcode/`)](#10-dead-code-deadcode)
11. [Working with Claude Code](#11-working-with-claude-code)
12. [Data and storage](#12-data-and-storage)
13. [Documentation index](#13-documentation-index)
14. [Troubleshooting](#14-troubleshooting)

---

## 1. Tech stack

| Area    | Choice                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------ |
| UI      | React 19, TypeScript, Tailwind CSS 4 (`@tailwindcss/vite`)                                       |
| Canvas  | Fabric.js 7, paper.js (boolean path operations)                                                  |
| State   | zustand 5: one store built from ~30 slices                                                       |
| Build   | Vite 8 (static site, one prerendered HTML page per public route)                                 |
| Storage | IndexedDB through `opendb-store` (local-first, no server)                                        |
| Tests   | Vitest + jsdom + Testing Library (unit / component), Playwright (end-to-end, Chromium + Firefox) |
| Quality | ESLint (flat config), Prettier, TypeScript type-check, husky + lint-staged pre-commit            |
| Hosting | GitHub Pages (static), optional Docker image (nginx) for self-hosting                            |
| Repo    | pnpm workspace (one install, one lockfile) + Turborepo (task graph and caching)                  |

Every dependency is pinned to an exact version (`pnpm-workspace.yaml`: `saveExact`, `engineStrict`). Tools shared by
several packages (TypeScript, ESLint, Prettier, Vitest, Playwright, …) are pinned **once** in the pnpm `catalog`.

## 2. Repository layout

```
fate/                         git root = pnpm workspace root
├── package.json              workspace scripts (turbo), root dev tools, packageManager pin (pnpm)
├── pnpm-workspace.yaml       workspace members, shared tool versions (catalog), install + supply-chain settings
├── pnpm-lock.yaml            THE lockfile for every app and package
├── turbo.json                task graph: what depends on what, what is cached
├── .nvmrc  .prettierrc       Node pin and Prettier config for the whole repo
├── .husky/                   git pre-commit hook (lint-staged, per-package rules)
├── .github/                  CI/CD: one separate pipeline per app (section 8)
├── apps/
│   ├── web/                  THE APPLICATION (package `fateboard`)
│   │   ├── src/              app source: components, store (zustand slices), lib, hooks, animation, character, scene
│   │   ├── e2e/              Playwright end-to-end specs
│   │   ├── public/           static assets (templates, gallery images, icons)
│   │   ├── docs/             all project docs (architecture, state, canvas, testing, bugs, roadmap, decisions, …)
│   │   ├── scripts/          guardrail checks (ratchets) used by CI, the Claude guard hook and a unit test
│   │   ├── docker/           nginx config for the container image
│   │   ├── .claude/          Claude Code setup: agents, skills, hooks, rules
│   │   ├── CLAUDE.md         instructions for Claude Code
│   │   ├── package.json      scripts + exact dependency versions
│   │   ├── .env.example      configuration template (copy to .env)
│   │   ├── Dockerfile        self-hosting image (build context: the repo root)
│   │   └── vite / vitest / playwright / eslint / tsconfig configs
│   └── desktop/              Electron desktop app (package `fateboard-desktop`; uses the web BUILD only, never its source)
├── packages/
│   ├── core/                 @fateboard/core: pure, framework-free shared code (see its README)
│   └── tsconfig/             @fateboard/tsconfig: shared TypeScript baselines (base.json, strict.json)
└── deadcode/                 git-ignored: removed code + old backups, kept locally only (section 10)
```

**One install at the root** (`pnpm install`) sets up every app and package. Run workspace-wide tasks from the root
(`pnpm check`, `pnpm build`), or one app's scripts with a filter (`pnpm --filter fateboard run e2e`) or from inside
that app (`cd apps/web && pnpm run e2e`). Apps never import each other's source: shared code goes into `packages/*`.

## 3. Requirements

- **Node.js 26.13.0 exactly** (root `.nvmrc`; `engineStrict` refuses other versions). Use
  [nvm](https://github.com/nvm-sh/nvm): `nvm install` / `nvm use` read `.nvmrc`.
- **pnpm**, the version pinned in the root `package.json` (`packageManager`). Node 25+ no longer ships corepack, so
  install it once: `npm install --global pnpm@12.21.0` (pnpm then follows the pin by itself).
- For end-to-end tests: Playwright's Chromium (installed once, see section 6).
- Optional: Docker, only to build the self-hosting image.

## 4. Setup (first time)

```bash
git clone https://github.com/pankajbisht/Fate.git fate
cd fate

nvm install                       # installs Node 26.13.0 from .nvmrc
nvm use
npm install --global pnpm@12.21.0 # once per machine
pnpm install                      # every app + package, exact versions, and the git pre-commit hook

cp apps/web/.env.example apps/web/.env   # then edit it (see below)
```

`.env` (git-ignored, lives in `apps/web`):

| Variable        | Required                 | What it does                                                                                                                                                                                                 |
| --------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_SITE_URL` | **yes, for every build** | Public origin, e.g. `https://www.fateboard.com`. Canonical links, Open Graph / JSON-LD URLs, `sitemap.xml` and `robots.txt` are built from it. `pnpm run build` stops with a clear error when it is missing. |
| `VITE_GA_ID`    | no                       | Google Analytics id. Loaded only in production builds and only when set.                                                                                                                                     |

## 5. Run the application

```bash
pnpm dev                 # from the repo root (turbo), or: cd apps/web && pnpm run dev
```

Open <http://localhost:5173/> (landing page) or <http://localhost:5173/draw> (the editor). The dev server reloads
on every change. Other routes: `/gallery`, `/help`, `/setting`, `/command-palette`.

## 6. Tests and quality checks

Workspace-wide, from the repo root (Turborepo runs each task in every package that has it, in dependency order,
and replays unchanged results from its cache):

| Command                             | What it does                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm check`                        | lint + type-check + format check + unit tests of every app and package        |
| `pnpm build`                        | builds everything that has a build (web site, desktop main process)           |
| `pnpm test` / `lint` / `type-check` | one task across the workspace                                                 |
| `pnpm package:desktop`              | web build → copy into the desktop app → unpacked Electron app, in one command |
| `pnpm graph`                        | prints the build task graph                                                   |

Per app (these run in `apps/web`; desktop's are in its README):

| Command                            | What it does                                                                                             |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm run test:run` / `pnpm test`  | All unit / component tests once (Vitest + jsdom)                                                         |
| `pnpm run test:watch`              | Vitest in watch mode                                                                                     |
| `pnpm run test:coverage`           | Tests with coverage; HTML report at `coverage/index.html`. Thresholds only go up                         |
| `pnpm run e2e`                     | Builds an E2E bundle and runs Playwright against `vite preview` (Chromium; Firefox with `E2E_FIREFOX=1`) |
| `pnpm run e2e:report`              | Opens the last Playwright HTML report                                                                    |
| `pnpm run lint`                    | ESLint (the warning limit is a ratchet: it may only go down)                                             |
| `pnpm run type-check`              | TypeScript for the app, the strict island, the build config and the E2E specs                            |
| `pnpm run format` / `format:check` | Prettier write / check for `src/**`                                                                      |
| `pnpm run check`                   | lint + type-check + format check                                                                         |
| `pnpm run report`                  | coverage + E2E (health report)                                                                           |

First E2E run only: `pnpm exec playwright install chromium` (and `firefox` for `E2E_FIREFOX=1`).

Before committing: `pnpm run check && pnpm run test:run` should pass. Guard tests in `src/__tests__/` enforce the
architecture (store API, storage boundary, file size budgets, no hidden failures), so a failing guard means a rule
was broken, not that the test is wrong.

## 7. Build, preview and Docker

```bash
cd apps/web
pnpm run build      # tsc -b, then vite build → apps/web/dist (needs VITE_SITE_URL); full type-check: pnpm run type-check
pnpm run preview    # serves dist/ on http://localhost:4173 (0.0.0.0)
```

Self-hosting image (multi-stage: Node builds, an unprivileged nginx serves the static files with the same routing as
GitHub Pages):

```bash
# from the repo root: the image needs the workspace lockfile and packages/*
docker build -f apps/web/Dockerfile --build-arg VITE_SITE_URL=https://www.example.com -t fateboard .
docker run --rm -p 8080:8080 fateboard     # http://localhost:8080
```

## 8. CI/CD and deployment

Each app has its **own, separate pipeline** in `.github/workflows/` at the repo root (GitHub only reads it
there). The web app's pipeline:

| Workflow           | Job (check name)                                                                                                                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web-ci.yml`       | entry point: detects changes and wires the stages below; `CI passed` is the required check                                                                                                                                                                                                     |
| `_web-quality.yml` | `Quality / Static analysis` (guardrails, audit, format, lint, type-check), `Quality / Unit tests` (3 shards, then one coverage merge)                                                                                                                                                          |
| `_web-e2e.yml`     | `Test / E2E` (Chromium + Firefox, 3 shards each, then `E2E report`: one merged HTML report)                                                                                                                                                                                                    |
| `_web-build.yml`   | `Build / Web bundle` (uploads the GitHub Pages artifact)                                                                                                                                                                                                                                       |
| `_web-image.yml`   | `Build / Container image` (build + smoke test)                                                                                                                                                                                                                                                 |
| `_web-deploy.yml`  | `Deploy / GitHub Pages` (push to `main` only, after `CI passed`), then a live smoke test: `/`, `/draw`, `/help`, `/gallery` answer 200, an unknown page 404, and every JS / CSS file `/draw` loads answers 200 (retries for 3 min; red job = check the site, roll back by reverting the merge) |

How the pipelines stay separate:

- Every `run:` step of the web pipeline works inside `apps/web` (`defaults.run.working-directory`). Dependencies
  come from one frozen install of the workspace, filtered to what the job needs (`filter: fateboard...` = the web
  app and the packages it uses), with Node from the root `.nvmrc`, pnpm from `packageManager` and the pnpm store
  cached on `pnpm-lock.yaml`. Artifacts come from `apps/web/dist`, `apps/web/coverage`, `apps/web/playwright-report`.
- `Quality / Static analysis` also checks the shared packages (`packages/*`: format, lint, types, unit tests), since
  every one of them is used by the web app.
- `Detect changes` decides per pull request: a PR that only touches another app (`apps/desktop/**`, or that app's
  workflows) skips **every** web job; a docs-only web PR (`apps/web/docs/**`, `apps/web/.claude/**`, `*.md`) runs
  Quality + Build but skips E2E and the image. Shared files (`.github/actions/**`, `packages/**`, root config) run
  the web pipeline. Pushes to `main` always run everything, then deploy.
- The shared setup action `.github/actions/setup-node-deps` takes a pnpm filter (`filter: fateboard...`), so a new
  app reuses it with its own package name.
- **Adding an app's pipeline** (e.g. desktop): create `desktop-ci.yml` + `_desktop-*.yml` with
  `working-directory: apps/desktop` and `filter: fateboard-desktop`, a change detector mirroring the web one, and a
  final job named `Desktop CI passed`; then add that name to the branch protection's required checks. Dependabot
  needs nothing: its one npm entry at `/` covers the whole workspace.
- The web pipeline's final job keeps the name **`CI passed`** because branch protection requires exactly that
  name; rename it to `Web CI passed` only together with the branch protection setting.

Deployment target: GitHub Pages serves the static files built by `pnpm run build`. Required repository variable:
`VITE_SITE_URL` (Settings → Secrets and variables → Actions → Variables); optional `VITE_GA_ID`.

## 9. Git workflow and hooks

- Work on a branch, never on `main`; open a pull request. Branch names: `feat/…`, `fix/…`, `refactor/…`, `chore/…`,
  `docs/…`.
- Commit messages follow Conventional Commits: `type(scope): subject`, e.g. `fix(canvas): keep the selection on zoom`
  (full rules: [CONVENTIONS](apps/web/docs/CONVENTIONS.md) "Git: branches and commits").
- Git hooks (root `.husky/`, installed by `pnpm install`; husky runs them with `node_modules/.bin` on PATH):

    | Hook            | What it checks                                                                                                                                                                                                                                                                                      |
    | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | `pre-commit`    | not on `main`; no npm / yarn / bun lockfile; no leftover conflict markers; when a `package.json` / `pnpm-workspace.yaml` / `pnpm-lock.yaml` is staged: the lockfile matches, is staged too and is one YAML document; then lint-staged (each package's own rules: Prettier + ESLint on staged files) |
    | `commit-msg`    | Conventional Commits with the rules of [CONVENTIONS](apps/web/docs/CONVENTIONS.md) "Git: branches and commits" (header ≤ 72, lowercase imperative subject), checked by the same validator Claude's `/fate-ship` uses; git's merge / revert and local `fixup!` / `squash!` commits pass              |
    | `pre-push`      | no direct push to `main`; a new remote branch must be named `<type>/<description>`; lint + type-check + format of the packages changed since `main` (`turbo --affected`, cached), and of the root files. Tests run in CI                                                                            |
    | `post-merge`    | reminds you to run `pnpm install` when a pull brought a new `pnpm-lock.yaml`                                                                                                                                                                                                                        |
    | `post-checkout` | the same reminder when switching to a branch with a different lockfile                                                                                                                                                                                                                              |

    Never skip them (`--no-verify`): fix what they report. Their shared helpers are in `.husky/lib/common.sh`.

- Never commit `.env`, build output (`dist/`, `coverage/`, …), `node_modules/` or anything in `deadcode/`.

## 10. Dead code (`deadcode/`)

`deadcode/` at the repo root holds code that was removed from the app, kept locally for reference. It is
**git-ignored**, so it is never committed or pushed.

```
deadcode/
├── apps/web/src/…      removed source files, at the same path they had in apps/web
└── backups/            .dead-code-backup-2026-11-06*.tar.gz (code deleted in the first clean-up)
```

Moved there on 2026-11-24 (nothing imported them; found with an import-graph check from `main.tsx`, every test
and every E2E spec): `src/App.css`, `src/components/config/booleanoperation.config.ts`,
`src/components/organisms/footer/ui/footer.styles.css`, `src/components/atoms/Label.tsx`,
`src/components/atoms/Toggle.tsx`.

Rule: every file in `apps/web/src` must be reachable from `main.tsx` or be a test / test helper. When code
becomes unused, move it to `deadcode/` (same path inside) instead of leaving it in the app.

## 11. Working with Claude Code

Open Claude Code **in `apps/web`** (that is where `CLAUDE.md` and `.claude/` are). There you get the project's
skills (`fate-task`, `fate-review`, `fate-refactor`, `fate-ship`, …), agents (`fate-reviewer`, `fate-verifier`,
…), the guard hook (blocks edits to `.env`, build output, the lockfile; asks before a guardrail is loosened) and
path-scoped rules. Details: [apps/web/docs/AGENT_GUIDE.md](apps/web/docs/AGENT_GUIDE.md).

## 12. Data and storage

Everything is stored locally in the browser; there is no server. The whole project (pages, animation, imported
photos) autosaves to IndexedDB (database `fateboard`); settings use `opendb-store`. Clearing site data erases your
boards, so use **File → Save Board** (`.fateboard`) or **Pages → Export project** for backups.

## 13. Documentation index

All docs are in [`apps/web/docs/`](apps/web/docs/):

| Doc                                                                                             | About                                                                                   |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [COMMANDS](COMMANDS.md)                                                                         | every command (workspace, apps, tests, dependencies, git, CI, Claude) with what it does |
| [ARCHITECTURE](apps/web/docs/ARCHITECTURE.md)                                                   | layers, data flow, canvas ownership, save / load, SEO, deploy                           |
| [STATE](apps/web/docs/STATE.md)                                                                 | every zustand slice and key                                                             |
| [CANVAS](apps/web/docs/CANVAS.md)                                                               | Fabric lifecycle, events, serialization, history, zoom / pan                            |
| [COMPONENTS](apps/web/docs/COMPONENTS.md)                                                       | panels, props, slices used                                                              |
| [CONVENTIONS](apps/web/docs/CONVENTIONS.md)                                                     | naming, TypeScript, errors, how to add a slice / panel / tool, git                      |
| [TESTING](apps/web/docs/TESTING.md)                                                             | test strategy, mocking Fabric, coverage, Playwright                                     |
| [BUGS](apps/web/docs/BUGS.md) / [BUGS_ARCHIVE](apps/web/docs/BUGS_ARCHIVE.md)                   | open / fixed bugs                                                                       |
| [ROADMAP](apps/web/docs/ROADMAP.md)                                                             | milestones and features                                                                 |
| [DECISIONS](apps/web/docs/DECISIONS.md)                                                         | decision log and open questions                                                         |
| [DESIGN](apps/web/docs/DESIGN.md)                                                               | brand tokens, text styles, dark mode, panel rules                                       |
| [CHARACTER_STUDIO](apps/web/docs/CHARACTER_STUDIO.md)                                           | characters, rigs, scenes                                                                |
| [PERFORMANCE_AUDIT](apps/web/docs/PERFORMANCE_AUDIT.md)                                         | runtime performance checklist                                                           |
| [PRODUCTION_READINESS](apps/web/docs/PRODUCTION_READINESS.md)                                   | ship verdict and what is left                                                           |
| [CODE_REVIEW](apps/web/docs/CODE_REVIEW.md)                                                     | review findings and refactor roadmap                                                    |
| [LIMITATIONS](apps/web/docs/LIMITATIONS.md)                                                     | browser limits vs a native editor                                                       |
| [PLATFORMS](apps/web/docs/PLATFORMS.md) / [BACKEND](apps/web/docs/BACKEND.md)                   | plans: PWA, extension, desktop, mobile, accounts, sync, AI                              |
| [AGENT_WORKFLOW](apps/web/docs/AGENT_WORKFLOW.md) / [AGENT_GUIDE](apps/web/docs/AGENT_GUIDE.md) | Claude Code skills, agents and hooks                                                    |

## 14. Troubleshooting

| Problem                                                | Fix                                                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ERR_PNPM_UNSUPPORTED_ENGINE`                          | Wrong Node version: `nvm use` at the repo root (needs 26.13.0).                                                                                         |
| `pnpm: command not found`                              | `npm install --global pnpm@12.21.0` (Node 25+ has no corepack).                                                                                         |
| `ERR_PNPM_IGNORED_BUILDS`                              | A new dependency wants an install script: approve it (or not) in `pnpm-workspace.yaml` `allowBuilds`.                                                   |
| `High-risk trust downgrade for "x@1.2.3"`              | A version has weaker provenance than an earlier one (possible takeover): check upstream before adding a reviewed exception to `trustPolicyExclude`.     |
| Turbo task shows stale output                          | `pnpm turbo run <task> --force` skips the cache once.                                                                                                   |
| Build stops: `VITE_SITE_URL is missing`                | Create `apps/web/.env` from `.env.example` and set `VITE_SITE_URL`.                                                                                     |
| E2E: `Executable doesn't exist`                        | `pnpm exec playwright install chromium` in `apps/web`.                                                                                                  |
| Many unrelated E2E timeouts                            | The machine is busy: check `uptime`, rerun with `pnpm run e2e --workers=2`.                                                                             |
| Pre-commit hook does not run                           | Run `pnpm install` at the repo root (its `prepare` script installs husky).                                                                              |
| Hook: `pnpm is not on PATH` (VS Code / GUI git client) | The client does not load your shell profile: put the PATH setup in `~/.config/husky/init.sh` (e.g. `export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"`). |
| Boards gone after clearing browser data                | Data is local only; restore from a `.fateboard` file or an exported project.                                                                            |
