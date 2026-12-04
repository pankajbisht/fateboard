---
name: desktop-ship
description: Commit and push desktop work only - branch, stage ONLY apps/desktop and the desktop-owned shared files, run the gates, write a Conventional Commit with the desktop scope, push. Use when asked to commit, push, ship or open a PR for desktop changes. Never stages web changes.
---

# Ship desktop work (without web changes)

The working tree may hold unrelated **web** changes. A desktop commit contains desktop files only.

## 1. Gates (stop on failure)

In `apps/desktop`: `pnpm run check` (lint, type-check, format, unit + coverage), `pnpm run build`, `pnpm run e2e`
(needs `pnpm run web:copy`). Packaging changed: also `pnpm run package:dir` + `pnpm run smoke:packaged`.
Report anything not verified. Never `--no-verify`.

## 2. Branch

On `main` → create `feat/desktop-<topic>` or `fix/desktop-<topic>` (`git switch -c`). Ask the owner before
switching if the tree has staged changes.

## 3. Stage only desktop-owned paths

Allowed (from the repo root):

```
apps/desktop/                       (everything, generated output is git-ignored)
.github/workflows/desktop-*.yml     desktop CI / release
apps/web/docs/DESKTOP.md            desktop plan + status
apps/web/docs/DECISIONS.md          only if this work added a decision line (check the diff first)
```

Shared files (`.github/dependabot.yml`, root `README.md`, `.github/actions/**`, `apps/web/CLAUDE.md`):
stage only the desktop hunks, and only after showing the owner the diff (`git diff -- <file>`); if a file also
has web hunks, ask the owner instead of using `git add -p` blindly.

Use explicit paths: `git add -- apps/desktop .github/workflows/desktop-ci.yml apps/web/docs/DESKTOP.md`.
**Never** `git add -A`, `git add .` or `git commit -a`. Then check `git diff --cached --stat`: any path outside
the list above → unstage it (`git restore --staged -- <path>`).

## 4. Commit

Conventional Commit, scope `desktop`: `feat(desktop): …`, `fix(desktop): …`, `test(desktop): …`,
`ci(desktop): …`, `docs(desktop): …`. Subject ≤ 72 chars, imperative. Body: what and why, security impact
(if any), tests run with results, not verified. End with the attribution line the session requires.

## 5. Push and PR

Push only when the owner asked (`git push -u origin <branch>`; never force, `--force-with-lease` only when
asked). PR (if asked): title = commit subject; body = summary, phase (DESKTOP.md §4a), security notes, test
results, not verified, follow-ups. Desktop CI runs on its own; it is not part of the web `CI passed` check.
