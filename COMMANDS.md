# Commands

Every command in this repo, grouped by what you want to do, each with what it does. The repo is a **pnpm
workspace + Turborepo** (README "Repository layout"): `apps/web` (package `fateboard`), `apps/desktop`
(`fateboard-desktop`), `packages/core` (`@fateboard/core`), `packages/tsconfig` (`@fateboard/tsconfig`).

**Four rules that save time**

1. **pnpm, never npm / yarn.** The pre-commit hook rejects an npm or yarn lockfile.
2. **Where to run.** Commands marked _root_ run in the repo root (`fate/`); app commands run inside that app's folder,
   or from the root with `pnpm --filter <package> run <script>` (section 6).
3. **Extra arguments go straight after the script name, with no `--`**: `pnpm run e2e e2e/help.spec.ts`. In this
   workspace `pnpm run <script> -- <args>` hands the `--` on to the script, and Vitest and Playwright then ignore
   every argument after it (a shard or one spec quietly runs the whole suite). The pre-commit hook and CI reject it.
4. **Never skip the git hooks** (`--no-verify`): fix what they report (section 10).

## Contents

1. [First-time setup](#1-first-time-setup)
2. [Workspace commands (root)](#2-workspace-commands-root)
3. [Web app (`apps/web`)](#3-web-app-appsweb)
4. [Desktop app (`apps/desktop`)](#4-desktop-app-appsdesktop)
5. [Shared package (`packages/core`)](#5-shared-package-packagescore)
6. [One package from the root: filters](#6-one-package-from-the-root-filters)
7. [Turborepo: cache, affected, graph](#7-turborepo-cache-affected-graph)
8. [Dependencies](#8-dependencies)
9. [Docker](#9-docker)
10. [Git: hooks and conventions](#10-git-hooks-and-conventions)
11. [CI/CD](#11-cicd)
12. [Helper scripts](#12-helper-scripts)
13. [Claude Code: skills and agents](#13-claude-code-skills-and-agents)
14. [When something goes wrong](#14-when-something-goes-wrong)

---

## 1. First-time setup

| Command (_root_)                         | What it does                                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `nvm install` / `nvm use`                | Installs / switches to Node 26.13.0 from `.nvmrc` (any other version is refused).                        |
| `npm install --global pnpm@12.21.0`      | Installs pnpm once per machine (Node 25+ has no corepack). Version = `packageManager` in `package.json`. |
| `pnpm install`                           | Installs every app and package from the one `pnpm-lock.yaml`, and the git hooks (`prepare: husky`).      |
| `cp apps/web/.env.example apps/web/.env` | Creates the web app's local config; set `VITE_SITE_URL` (every build needs it).                          |
| `pnpm exec playwright install chromium`  | Downloads the browser for E2E tests (run in `apps/web`; add `firefox` for Firefox runs).                 |

## 2. Workspace commands (root)

Turborepo runs each task in every package that has it, in dependency order, and replays unchanged results from
its cache (section 7).

| Command (_root_)       | What it does                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`             | Starts the web app's Vite dev server: <http://localhost:5173/> (editor at `/draw`).                           |
| `pnpm check`           | The full gate: lint + type-check + format check + unit tests of every package, then the root files' format.   |
| `pnpm build`           | Builds everything that has a build: the web site (`apps/web/dist`) and the desktop main process.              |
| `pnpm build:web`       | Builds the web site only.                                                                                     |
| `pnpm lint`            | ESLint in every package.                                                                                      |
| `pnpm type-check`      | TypeScript in every package.                                                                                  |
| `pnpm test`            | Unit tests (Vitest) of every package, once.                                                                   |
| `pnpm format`          | Prettier writes every package's files and the root files (`*`, `.github/**`).                                 |
| `pnpm format:check`    | The same, check only.                                                                                         |
| `pnpm e2e`             | Every E2E suite: web (Playwright) and desktop (Electron); desktop first gets the web build copied in.         |
| `pnpm desktop`         | Builds the web app, copies it into the desktop app and starts Electron. Prefix `VITE_GA_ID=` (analytics off). |
| `pnpm package:desktop` | Web build → copy → unpacked desktop app in `apps/desktop/release/`. Prefix `VITE_GA_ID=`.                     |
| `pnpm graph`           | Prints the build task graph (DOT format) Turborepo will run.                                                  |

## 3. Web app (`apps/web`)

Run in `apps/web` (or from the root: `pnpm --filter fateboard run <script>`).

### Run and build

| Command                   | What it does                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm run dev`            | Vite dev server with hot reload, <http://localhost:5173/>.                                                |
| `pnpm run build`          | `tsc -b` then `vite build` → `dist/` (one prerendered HTML page per public route). Needs `VITE_SITE_URL`. |
| `pnpm run build:no-check` | `vite build` only, no TypeScript check.                                                                   |
| `pnpm run preview`        | Serves `dist/` at <http://localhost:4173/> (on 0.0.0.0, so a phone on the same network can open it).      |
| `pnpm run build:e2e`      | Builds the E2E bundle (`--mode e2e`) into `dist-e2e/` (Playwright does this by itself).                   |
| `pnpm run clean`          | Deletes `dist/`.                                                                                          |

### Quality

| Command                 | What it does                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm run check`        | lint + type-check + format check (no tests).                                                            |
| `pnpm run lint`         | ESLint. The warning limit (`--max-warnings 1`) is a ratchet: it may only go down.                       |
| `pnpm run type-check`   | TypeScript for the app, the strict island (`tsconfig.strict.json`), the build config and the E2E specs. |
| `pnpm run format`       | Prettier writes `src/**`.                                                                               |
| `pnpm run format:check` | Prettier checks `src/**`.                                                                               |

### Unit tests (Vitest)

| Command                                         | What it does                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm test` / `pnpm run test:run`               | Every unit and component test once (jsdom).                                           |
| `pnpm run test:watch`                           | Watch mode: reruns the tests of what you change.                                      |
| `pnpm run test:changed`                         | Only the tests touched by uncommitted changes.                                        |
| `pnpm run test:coverage`                        | All tests with coverage; HTML report at `coverage/index.html`. Thresholds only go up. |
| `pnpm exec vitest run src/path/file.test.ts`    | One test file.                                                                        |
| `pnpm exec vitest run -t "part of a test name"` | Only the tests whose name matches.                                                    |
| `pnpm exec vitest related --run src/a.ts`       | The tests that import the given source files.                                         |
| `pnpm run test:shard --shard=1/3`               | One third of the files, with a blob report (what CI runs per shard).                  |
| `pnpm run test:merge`                           | Merges the shard reports into one coverage report (CI).                               |

### End-to-end tests (Playwright)

The first run downloads nothing by itself: install the browser once (section 1). Each run builds `dist-e2e/` and
tests it through `vite preview`.

| Command                                           | What it does                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm run e2e`                                    | The whole E2E suite (Chromium projects).                                |
| `pnpm run e2e e2e/settings.spec.ts`               | One spec file (several files: list them).                               |
| `pnpm run e2e e2e/help.spec.ts -g "search finds"` | One test, by part of its name (`-g` = grep on test titles).             |
| `pnpm run e2e --project=desktop-chromium`         | One project (`desktop-chromium`, `laptop-chromium`, `desktop-firefox`). |
| `E2E_FIREFOX=1 pnpm run e2e`                      | Adds the Firefox project.                                               |
| `pnpm run e2e --workers=2`                        | Fewer parallel browsers: use it when the machine is busy (`uptime`).    |
| `pnpm run e2e --reporter=line`                    | One line per test (short output).                                       |
| `pnpm run e2e --headed` / `--ui` / `--debug`      | Watch the browser / Playwright's UI mode / step through a test.         |
| `pnpm run e2e --list`                             | Lists the tests without running them.                                   |
| `pnpm run e2e:report`                             | Opens the last HTML report.                                             |
| `pnpm run report`                                 | Coverage + the full E2E suite (health report).                          |

## 4. Desktop app (`apps/desktop`)

Run in `apps/desktop`. The desktop app uses only the web app's **build**: build the web app first (or use the root
`pnpm desktop` / `pnpm package:desktop`, which do it for you).

| Command                                | What it does                                                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `pnpm run web:copy`                    | Copies `apps/web/dist` into `renderer/` (another folder: `FATEBOARD_WEB_DIST=<dir> pnpm run web:copy`).         |
| `pnpm run build`                       | Bundles the Electron main process (`src/main`) with esbuild into `dist/main/main.js`.                           |
| `pnpm start`                           | Builds the main process and starts the app (uses the copied `renderer/`).                                       |
| `pnpm run check`                       | lint + type-check + format check + unit tests with coverage thresholds (≥ 90 %).                                |
| `pnpm run lint` / `type-check`         | ESLint (0 warnings allowed, type-aware rules) / TypeScript.                                                     |
| `pnpm test` / `pnpm run test:coverage` | Unit tests once / with coverage.                                                                                |
| `pnpm run format` / `format:check`     | Prettier on every file of the app.                                                                              |
| `pnpm run e2e`                         | Playwright against the real Electron app (needs `web:copy` + `build` first).                                    |
| `pnpm run package:dir`                 | Unsigned app folder in `release/` (Mac without a signing identity: prefix `CSC_IDENTITY_AUTO_DISCOVERY=false`). |
| `pnpm run package`                     | Unsigned installers in `release/`.                                                                              |
| `pnpm run smoke:packaged`              | Checks the packaged app: fuses set, it starts, it refuses debug switches. **Quit any open Fateboard first.**    |
| `pnpm run audit`                       | Dependency audit; fails on high / critical advisories.                                                          |
| `pnpm run electron:support`            | Fails if the installed Electron major is no longer supported (needs network).                                   |

## 5. Shared package (`packages/core`)

Run in `packages/core` (or `pnpm --filter @fateboard/core run <script>`).

| Command                            | What it does                                                                        |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| `pnpm test`                        | Its unit tests, including the purity guard (no React, Fabric, store or app import). |
| `pnpm run test:coverage`           | The same with coverage.                                                             |
| `pnpm run lint` / `type-check`     | ESLint (0 warnings, bans app imports) / strict TypeScript.                          |
| `pnpm run format` / `format:check` | Prettier write / check.                                                             |

## 6. One package from the root: filters

| Command (_root_)                                     | What it does                                                                 |
| ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| `pnpm --filter fateboard run <script>`               | Runs a web script from the root (e.g. `pnpm --filter fateboard run e2e`).    |
| `pnpm --filter fateboard-desktop run <script>`       | Runs a desktop script.                                                       |
| `pnpm --filter @fateboard/core run <script>`         | Runs a core script.                                                          |
| `pnpm --filter "./packages/**" --recursive run test` | Runs a script in every shared package that has it.                           |
| `pnpm --filter "fateboard..." install`               | Installs only the web app and the workspace packages it uses (CI does this). |
| `pnpm turbo run lint --filter=fateboard`             | The same through Turborepo, with its cache.                                  |

## 7. Turborepo: cache, affected, graph

| Command (_root_)                        | What it does                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm turbo run <task>`                 | Runs a task (`build`, `lint`, `type-check`, `test`, `e2e`, …) in every package that has it. |
| `pnpm turbo run <task> --affected`      | Only in packages changed since `main` (what the pre-push hook runs).                        |
| `pnpm turbo run <task> --force`         | Ignores the cache once (use when a cached result looks stale).                              |
| `pnpm turbo run <task> --dry=json`      | Shows what would run, and the cache hash of each task, without running anything.            |
| `pnpm turbo run <task> --continue`      | Keeps going after a failure, so you see every failing package.                              |
| `pnpm turbo run <task> --concurrency=2` | Fewer tasks at once (a busy machine).                                                       |
| `pnpm turbo run build --graph`          | Prints the task graph (same as `pnpm graph`).                                               |
| `pnpm turbo prune fateboard --docker`   | Writes a minimal copy of the workspace for one package (optional Docker strategy).          |

The cache lives in `.turbo/` (git-ignored). Task inputs, outputs and the desktop order (`web:copy` waits for the
web build) are in `turbo.json`.

## 8. Dependencies

Versions are always exact. Tools shared by several packages (TypeScript, ESLint, Prettier, Vitest, Playwright,
`@types/node`, …) are written as `"catalog:"` and pinned once in the root `pnpm-workspace.yaml`.

| Command                                                       | What it does                                                                                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `pnpm add <pkg>@<version>` (in an app / package folder)       | Adds a runtime dependency to that package (`-D` for a dev dependency).                               |
| `pnpm add -D -w <pkg>@<version>` (_root_)                     | Adds a dev tool to the workspace root (hooks, Turborepo, Prettier).                                  |
| `pnpm remove <pkg>` (in the package folder)                   | Removes a dependency.                                                                                |
| Edit `catalog:` in `pnpm-workspace.yaml`, then `pnpm install` | Bumps a shared tool for every package at once.                                                       |
| `pnpm update <pkg>@<version>` (in the package folder)         | Moves a dependency to the given version.                                                             |
| `pnpm outdated --recursive`                                   | Lists dependencies with newer versions, in every package.                                            |
| `pnpm why <pkg>`                                              | Shows which packages pull a dependency in.                                                           |
| `pnpm audit --prod --audit-level high`                        | Advisories in runtime dependencies (what CI checks for the web app).                                 |
| `pnpm peers check`                                            | Lists unmet peer dependencies.                                                                       |
| `pnpm licenses list`                                          | Licences of the installed packages.                                                                  |
| `pnpm dedupe`                                                 | Removes duplicate versions from the lockfile where the ranges allow it.                              |
| `pnpm approve-builds`                                         | Asks which blocked install scripts may run (after `ERR_PNPM_IGNORED_BUILDS`); writes `allowBuilds`.  |
| `pnpm install --frozen-lockfile --lockfile-only`              | Checks that `pnpm-lock.yaml` matches every `package.json` without installing (what pre-commit runs). |
| `pnpm store prune`                                            | Frees disk space: deletes packages no project uses any more from the global store.                   |

Install policies (all in `pnpm-workspace.yaml`): `allowBuilds` (which install scripts may run), `trustPolicy:
no-downgrade` + `trustPolicyExclude` (a version with weaker publish provenance than an earlier one fails the
install until it is reviewed), `pmOnFail: ignore` (keeps `pnpm-lock.yaml` one YAML document, so Dependabot reads it).

## 9. Docker

| Command (_root_)                                                                                       | What it does                                                     |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `docker build -f apps/web/Dockerfile --build-arg VITE_SITE_URL=https://www.example.com -t fateboard .` | Builds the self-hosting image (context = the repo root).         |
| `docker run --rm -p 8080:8080 fateboard`                                                               | Serves the site at <http://localhost:8080/> as a non-root nginx. |

## 10. Git: hooks and conventions

The hooks in the root `.husky/` run by themselves; this is what each one does and what to do when it says no.

| When                 | Hook            | What it checks                                                                                                                                                                 |
| -------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `git commit`         | `pre-commit`    | Not on `main`; no npm / yarn / bun lockfile; no conflict markers; lockfile in sync, staged and one document when manifests change; then Prettier + ESLint on the staged files. |
| `git commit`         | `commit-msg`    | `type(scope): subject`, header ≤ 72, lowercase imperative subject, no final period (CONVENTIONS "Git").                                                                        |
| `git push`           | `pre-push`      | No push to `main`; a new branch is named `<type>/<description>`; lint + type-check + format of changed packages.                                                               |
| `git pull` / `merge` | `post-merge`    | Says "run pnpm install" when the lockfile changed.                                                                                                                             |
| `git switch`         | `post-checkout` | The same, when the other branch has a different lockfile.                                                                                                                      |

| Command (_root_)                                                            | What it does                                                                                                    |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `git switch -c fix/bug-123-short-description`                               | Starts work on a branch (types: `feat fix perf refactor test docs build ci chore style revert hotfix release`). |
| `node apps/web/.claude/skills/fate-ship/scripts/validate.mjs message -`     | Checks a commit message from stdin (or a file) before committing.                                               |
| `node apps/web/.claude/skills/fate-ship/scripts/validate.mjs branch <name>` | Checks a branch name.                                                                                           |
| `node apps/web/.claude/skills/fate-ship/scripts/validate.mjs staged`        | Checks the staged files (secrets, `.env`, build output, big files).                                             |
| `git commit --edit --file .git/COMMIT_EDITMSG`                              | Reopens a rejected message to fix it (it is kept).                                                              |
| `pnpm install` (or `pnpm run prepare`)                                      | Reinstalls the hooks if they stop running.                                                                      |

## 11. CI/CD

GitHub Actions run by themselves on pull requests and pushes to `main` (README "CI/CD and deployment"). Each job
installs with `pnpm install --frozen-lockfile --filter <package>` and runs the same scripts as above.

| Workflow         | Runs                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web-ci.yml`     | Web: static analysis (+ shared packages), unit test shards, E2E shards, web bundle, container image; `CI passed`; deploy to GitHub Pages from `main`. |
| `desktop-ci.yml` | Desktop: checks, web bundle, Electron E2E + unsigned package + packaged smoke on Windows, macOS, Linux; nightly too.                                  |

| Command                                              | What it does                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `gh workflow run web-ci.yml --ref <branch>`          | Starts the web pipeline by hand (GitHub CLI; also the "Run workflow" button on GitHub). |
| `gh workflow run desktop-ci.yml --ref <branch>`      | Starts the desktop pipeline by hand.                                                    |
| `bash -c '<the step's run: line>'` in the app folder | Reproduces a CI step locally (bash, as CI: zsh treats `$VARS` differently).             |

## 12. Helper scripts

| Command                                                                            | Run in         | What it does                                                                                                                 |
| ---------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `node scripts/guardrails/check-ratchets.mjs [baseRef]`                             | `apps/web`     | Fails if a ratchet (lint limit, coverage, size ceilings) loosened or a public store key was removed vs `baseRef` (CI).       |
| `node .claude/skills/fate-seo/scripts/seo-audit.mjs`                               | `apps/web`     | Audits the built `dist/` like a crawler: titles, descriptions, canonicals, sitemap, robots, 404. Run `pnpm run build` first. |
| `node .claude/skills/fate-perf/scripts/bundle-report.mjs [--save f] [--compare f]` | `apps/web`     | What each page downloads (startup and per-route chunks), from the built `dist/`; compare two builds.                         |
| `node .claude/skills/fate-review/scripts/metrics.mjs [--changed \| files…]`        | `apps/web`     | File size against its budget, plus hook and state counts: finds files that are too big.                                      |
| `node scripts/character/render-sheet.mjs <mode> --out <file.png>`                  | `apps/web`     | Renders Character Studio contact sheets to look at (skill `fate-character`).                                                 |
| `pnpm run smoke:packaged`                                                          | `apps/desktop` | Packaged-app check (section 4).                                                                                              |

## 13. Claude Code: skills and agents

Open Claude Code **in the app's folder** (`apps/web` or `apps/desktop`): each has its own skills, agents and hooks.
Type a skill as a slash command (e.g. `/fate-task fix BUG-288`). Full guide with example prompts:
[apps/web/docs/AGENT_GUIDE.md](apps/web/docs/AGENT_GUIDE.md).

**Web skills** (`apps/web`)

| Skill             | Use it to                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `/fate-task`      | Fix a bug or build a feature end to end: plan, test first, fix, docs, verify.                 |
| `/fate-review`    | Review a diff, branch, PR, file or folder against the project rules (findings with evidence). |
| `/fate-refactor`  | Split a too-big component, slice or module without changing behaviour.                        |
| `/fate-new-slice` | Add a new zustand store slice correctly, test first.                                          |
| `/fate-ship`      | Branch, stage, write a Conventional Commit, commit through the hooks and push.                |
| `/fate-readiness` | Production-readiness audit with a Deploy YES / NO answer.                                     |
| `/fate-seo`       | SEO check after a change to a public page, route, links, `index.html` or `public/`.           |
| `/fate-perf`      | Loading-performance check (chunks, lazy loading) before and after a change.                   |
| `/fate-character` | Fix or restyle how a Character Studio character looks, checked with contact sheets.           |

**Desktop skills** (`apps/desktop`)

| Skill                       | Use it to                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `/desktop-task`             | Any desktop change end to end, from plan to verified, documented change.             |
| `/desktop-ipc`              | Add or change a bridge method between the editor page and the Electron main process. |
| `/desktop-electron-upgrade` | Upgrade Electron / electron-builder safely.                                          |
| `/desktop-ship`             | Commit and push desktop work only, through the gates.                                |

**Agents** (Claude starts them itself, or ask by name)

| Agent                                  | What it does                                                      |
| -------------------------------------- | ----------------------------------------------------------------- |
| `fate-architect` / `desktop-architect` | Read-only planner before a split, a new slice or a desktop phase. |
| `fate-reviewer` / `desktop-reviewer`   | Read-only senior review of a change (give it the changed files).  |
| `fate-debugger` / `desktop-debugger`   | Root-cause investigation of a bug or failing test.                |
| `fate-verifier` / `desktop-verifier`   | Runs the quality gates and reports pass / fail.                   |
| `fate-character-inspector`             | Visual QA of characters with rendered contact sheets.             |
| `desktop-security`                     | Read-only Electron security audit before a release.               |

## 14. When something goes wrong

| Problem                                          | Command                                                                                              |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Many unrelated E2E timeouts                      | `uptime` (load), then `pnpm run e2e --workers=2`.                                                    |
| `Executable doesn't exist` (E2E)                 | `pnpm exec playwright install chromium` in `apps/web`.                                               |
| `ERR_PNPM_UNSUPPORTED_ENGINE`                    | `nvm use` (Node 26.13.0) and `pnpm -v` (12.21.0).                                                    |
| `pnpm: command not found` (also inside a hook)   | `npm install --global pnpm@12.21.0`; GUI git client: put the nvm setup in `~/.config/husky/init.sh`. |
| `ERR_PNPM_IGNORED_BUILDS`                        | `pnpm approve-builds`, approving only what you can explain.                                          |
| `High-risk trust downgrade for "x@1.2.3"`        | Check the package's release on GitHub before adding it to `trustPolicyExclude`.                      |
| Lockfile out of date (pre-commit or CI)          | `pnpm install`, then `git add pnpm-lock.yaml`.                                                       |
| A Turborepo result looks stale                   | `pnpm turbo run <task> --force`.                                                                     |
| Odd install state after switching branches       | `pnpm install` (the post-checkout hook tells you when).                                              |
| `smoke:packaged`: "Fateboard is already running" | Quit the open Fateboard (Fateboard > Quit), then rerun.                                              |
| Build stops: `VITE_SITE_URL is missing`          | Set it in `apps/web/.env` (copy `.env.example`).                                                     |
