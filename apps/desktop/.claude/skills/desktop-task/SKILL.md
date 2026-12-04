---
name: desktop-task
description: End-to-end workflow for any change in the Fateboard desktop app (apps/desktop, Electron) from plan to verified, documented change. Use when starting a desktop phase step (D2–D8), a desktop bug fix or feature, or any change to the main process, protocol, menus, IPC, packaging or desktop CI.
---

# Deliver one desktop change

One task per session. Work in `apps/desktop`; the web project is off limits (separation rule).

## 1. Understand

- Restate the task. Find its phase in `../web/docs/DESKTOP.md` §4 / §4a (read sections only).
- Read the code it touches and `CLAUDE.md`. Reproduce a bug with a test or `pnpm start` before fixing it.

## 2. Plan (before editing)

Files, tests, risks, docs. For a phase step or anything touching IPC / bridge / packaging / updates, get a plan
from the `desktop-architect` agent. **Stop and ask the owner** if the plan:

- weakens any security setting (webPreferences, CSP, permissions, URL rules, fuses, debug-switch exit);
- needs a change in `apps/web` (that is a separate web session, through `src/platform/` only);
- adds a dependency, an install script, a native module, a new permission or OS prompt;
- changes app identity (appId, protocol, file association) or the release / update flow.

## 3. Test first

- Pure logic (`policy.ts`, `assets.ts`, future `ipc/`, `files.ts`): unit test in `src/main/__tests__/`.
- User-visible behaviour: `e2e/*.spec.ts` (Playwright `_electron`, isolated profile via
  `FATEBOARD_USER_DATA_DIR`).
- Packaging: `scripts/smoke-packaged.mjs` checks. See it fail for the right reason.

## 4. Implement

Smallest correct diff. Electron wiring stays thin; rules go in pure modules (Tauri-ready, §15). New IPC: skill
`desktop-ipc`. Never `file://`, remote URLs, `ipcMain.on`, `sendSync`, or exposing `ipcRenderer`.

## 5. Verify

`pnpm run check`, `pnpm run build`, `pnpm run e2e` (summary output only). Packaging touched: also
`pnpm run package:dir` and `pnpm run smoke:packaged`. Risky or multi-area: `desktop-verifier` and
`desktop-reviewer` with the changed files; security-relevant: `desktop-security` too, and `/security-review`.
Fix confirmed findings.

## 6. Document and report

- `../web/docs/DESKTOP.md` §4a status row updated; decisions appended to `../web/docs/DECISIONS.md` (those two
  web docs are the only web files a desktop session may edit).
- `README.md` / `CLAUDE.md` here if commands or rules changed.
- Report: what and why, files changed, commands with results, not verified, follow-ups. Commit only when asked.
