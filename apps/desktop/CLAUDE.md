# fateboard desktop: CLAUDE.md

Electron shell for the Fateboard web app. Run Claude Code and every command **here, in `apps/desktop`**. Plan and
phase status: `../web/docs/DESKTOP.md` (read sections, not the file: `grep -n '^## ' ../web/docs/DESKTOP.md`).
Commands and layout: `README.md`.

## Never do

- Never mix web and desktop: no import of `../web` source, no web dependency here (react, fabric, zustand, vite),
  no Electron code, dependency or config in `apps/web`. Desktop consumes only the web **build** (`pnpm run web:copy`).
- Never weaken security to make something work: `SECURE_WEB_PREFERENCES`, the CSP in `assets.ts`, the permission
  list and URL rules in `policy.ts`, the fuses in `electron-builder.yml`, the debug-switch exit in `main.ts`. A
  change there needs the owner and a `../web/docs/DECISIONS.md` entry, and its tests updated, not deleted.
- Never load `file://`, `http://localhost` or any remote URL in a window; never enable `nodeIntegration`, turn off
  `sandbox` / `contextIsolation`, or expose `ipcRenderer` itself from a preload.
- Never put signing keys, certificates or update keys in the repo or in PR CI; signing is the `release` environment.
- Never use `^` / `~` versions; never approve a new install script without saying why.

## Rules

- Security rules are pure functions in `policy.ts` / `assets.ts` with unit tests; Electron wiring stays thin.
- Future IPC (D2): `ipcMain.handle` only, check the sender is `app://fateboard`, validate every input, typed errors;
  the preload exposes named functions of the shell-neutral `DesktopBridge` (DESKTOP.md §3) so Tauri can replace it.
- Done = `pnpm run check` (lint, types, format, unit + coverage ≥ 90 %) and `pnpm run e2e` pass, `../web/docs/DESKTOP.md` §4a updated, decisions logged.

## Agent setup (`.claude/`, separate from the web project's)

| Kind  | Name                                 | Use                                                                                                                   |
| ----- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Skill | `desktop-task`                       | Any desktop change: plan → test first → implement → verify → docs                                                     |
| Skill | `desktop-ipc`                        | Adding a bridge method (preload + `ipcMain.handle`, sender check, validation)                                         |
| Skill | `desktop-electron-upgrade`           | Routine / security Electron upgrade                                                                                   |
| Skill | `desktop-ship`                       | Commit / push desktop work only (never stages web changes)                                                            |
| Agent | `desktop-architect`                  | Plan a phase or an IPC / packaging / update change (read-only)                                                        |
| Agent | `desktop-reviewer`                   | Review changed files: security, separation, lifecycle, Tauri-readiness (read-only)                                    |
| Agent | `desktop-security`                   | Electron security audit against DESKTOP.md §5 (read-only)                                                             |
| Agent | `desktop-debugger`                   | Root cause of start-up, blank window, crash, packaged-only or one-OS CI failures (read-only)                          |
| Agent | `desktop-verifier`                   | Run all gates incl. E2E and packaged smoke, report root causes (read-only)                                            |
| Rules | `.claude/rules/*.md`                 | Loaded by path: main process / preload, tests, packaging + CI                                                         |
| Hooks | `guard` · `post-edit` · `stop-check` | Block / ask before risky edits and commands · Prettier + ESLint per edit · `tsc` + related tests at the end of a turn |

The guard (`.claude/hooks/rules.mjs`, tested in `.claude/hooks/__tests__/`) **blocks** edits of web files
(except `../web/docs/DESKTOP.md` and `DECISIONS.md`), imports of web source, generated files, signing files,
credentials, publishing and skipped git hooks; it **asks the owner** before anything that weakens Electron
security (webPreferences, CSP, `file://` / remote loads, `ipcMain.on`, insecure switches, fuses), hides a failure
(`.skip`, `@ts-ignore`), deletes tests, approves install scripts or touches the keychain.
