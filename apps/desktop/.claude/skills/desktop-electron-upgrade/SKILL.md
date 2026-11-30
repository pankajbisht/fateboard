---
name: desktop-electron-upgrade
description: Upgrade Electron (and electron-builder) in apps/desktop safely - check support and security releases, read breaking changes, bump exact versions, re-verify security settings, fuses, E2E and the packaged app. Use for the routine upgrade (at least every 8 weeks), a Chromium / Electron security release, a Dependabot Electron PR, or when asked to update Electron.
---

# Upgrade Electron

Electron bundles Chromium, so staying current is a security requirement (DESKTOP.md §5.2): at least every
8 weeks, within days of a security release. Electron supports the latest 3 major versions.

## Steps

1. **Where we are**: `pnpm ls electron electron-builder`; latest: `npm view electron version`,
   `npm view electron-builder version`. Note if the current major is out of support.
2. **Read the changes** between the versions: Electron "Breaking Changes" doc and release notes for every major
   crossed (look for: webPreferences defaults, protocol / session APIs, permission handler signatures,
   `app.getAppMetrics`, removed APIs, macOS / Windows minimum versions). List what touches our code
   (`src/main/*`, `e2e/*`, `scripts/*`). Ask the owner before crossing a major that drops an OS we support.
3. **Bump exact versions** (owner approves the install): in `apps/desktop`, `pnpm add -D electron@<v>` (and
   electron-builder if needed); `saveExact` keeps it exact. A new install script stops the install
   (`ERR_PNPM_IGNORED_BUILDS`): approve nothing new in the root `pnpm-workspace.yaml` `allowBuilds` without a reason.
4. **Fix** type errors (`pnpm run type-check`) and API changes. Never "fix" by weakening a security setting.
5. **Verify** (skill `desktop-task` §5): `pnpm run check`, `pnpm run build`, `pnpm run e2e`,
   `pnpm run package:dir` + `pnpm run smoke:packaged` (fuses can change between majors), and `desktop-security`
   for a major upgrade.
6. **Record**: `../web/docs/DESKTOP.md` §4a (Electron version), a `../web/docs/DECISIONS.md` line for a major,
   README version mentions.

Report: from → to, breaking changes that applied and how they were handled, gate results, not verified.
