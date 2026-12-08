# Desktop app: Windows, macOS, Linux + download page

Full plan for shipping Fateboard as an installable desktop app on all three systems, with signed auto-updates
and a download page (latest + version history) on the website. Written 2026-11-30. Status: **D1 done (2026-11-30)**, rest
planned; see §4a. It expands [PLATFORMS.md](PLATFORMS.md) Phase 3 and keeps its rules (one web codebase, thin shell,
platform code only behind `src/platform/`). Anything marked `UNKNOWN - verify` must be checked before it is
relied on.

**Owner decision 2026-11-30: Electron first, Tauri later** (DECISIONS.md, Q14). Part A (§1–§13) is the
Electron app we build now. Part B (§14–§17) is the planned move to Tauri 2 and how to keep it cheap. Sections
marked _shared_ apply to both shells.

Agents: read the section you need (`grep -n '^## ' docs/DESKTOP.md`). Phases are in order; each has an exit
check that must pass before the next starts.

## 1. Summary

| Topic           | Now: Electron (Part A)                                                                         | Later: Tauri 2 (Part B)                                        |
| --------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Why             | Same Chromium as our tests on every OS, TypeScript only, mature tooling: fastest to ship       | Small installers, low memory, one shell for desktop + mobile   |
| Engine          | Bundled Chromium (identical on Windows, macOS, Linux)                                          | WebView2 (Windows), WebKit (macOS, Linux, iOS)                 |
| Native code     | TypeScript (main + preload)                                                                    | Rust                                                           |
| Code location   | `apps/desktop/` (own project), loads the `apps/web` build made with `VITE_TARGET=desktop`      | `apps/desktop-tauri/` next to it until the switch is done      |
| Platform access | Only through `src/platform/`; the editor never imports Electron or Tauri                       | Same port, new adapter; editor unchanged                       |
| Packaging       | `electron-builder`: NSIS `.exe` + `.msi`, universal `.dmg` + `.zip`, `.AppImage` `.deb` `.rpm` | Tauri bundler: same formats                                    |
| Updates         | `electron-updater`, channels `stable` / `beta`                                                 | Tauri updater plugin; one "bridge" Electron release hands over |
| Signing         | Windows code signing, Apple Developer ID + notarization, GPG-signed Linux checksums            | Same certificates reused                                       |
| Download page   | `/download` + `/download/releases` fed by a static `releases.json` (shell-independent)         | Unchanged; assets just change                                  |

## 2. Before desktop: what is missing today (shared)

1. **Platform port.** `src/platform/` does not exist yet. Create the port (files, dialogs, menus, window,
   clipboard, deep links, updates, app info) with a `web` adapter that keeps today's behaviour.
2. **Desktop build target.** `VITE_TARGET=desktop` → hash routing, no SEO pre-render, no analytics, output
   `dist-desktop/`.
3. **File format** (Q17). `.fateboard` needs a version field, a schema and migrations **before** the first
   public release. Files written by v1.0 must open in every later version, in either shell.
4. **WebKit E2E** (Playwright `webkit` project). Not needed for Electron, but it is the entry ticket for Tauri
   and for any iPad app. Start it now as a non-blocking CI job so the gap is known and shrinks over time.

PWA (PLATFORMS Phase 1) is useful but does not block desktop.

---

# Part A: Electron (build now)

## 3. Architecture

```
apps/web (React + Fabric, unchanged editor)
   └─ src/platform/
        port.ts          ← interface: openFile, saveFile, recentFiles, menu, window, updates, deepLink …
        bridge.ts        ← DesktopBridge type: the ONLY contract between the page and any desktop shell
        web/             ← browser adapter (File System Access API / download fallback)
        desktop/         ← implements the port by calling window.fateboard (a DesktopBridge)
        index.ts         ← picks the adapter from import.meta.env.VITE_TARGET

apps/desktop (Electron)
   package.json         ← own deps + lockfile, exact versions, Electron pinned
   electron-builder.yml ← targets, signing, publish, file associations, protocols
   src/main/
     main.ts            ← app lifecycle, single instance, deep link, window state, security setup
     protocol.ts        ← serves dist-desktop/ from app://fateboard (never file://)
     security.ts        ← navigation/permission/window-open guards (one place, unit tested)
     ipc/               ← one handler per bridge method: validate sender + input, then act
     files.ts           ← read/write .fateboard (atomic write, backup, size limits)
     menu.ts            ← native menus that call editor commands
     updater.ts         ← electron-updater, channels, enterprise policy
   src/preload/
     preload.ts         ← contextBridge.exposeInMainWorld('fateboard', bridge) — typed, nothing else
```

Rules:

- **`DesktopBridge` is shell-neutral.** Plain data in and out (strings, numbers, `ArrayBuffer`, typed errors),
  no Electron types, no events objects, no Node types. This is what makes Tauri a later swap of the shell
  folder only (§15).
- **Main process stays small.** Only what the web cannot do: file system, menus, single instance, updates, OS
  integration. Editor logic never moves into the main process.
- **Guard test**: `electron` / `@tauri-apps/*` may not be imported anywhere in `apps/web/src`, and the editor
  may import only `@/platform`, the same way `@/lib/storage` is guarded today.
- **Commands are the source of truth for menus.** Native menu items send command ids; the page runs the same
  keyboard commands (`toolbars/ui/*Config.tsx`).
- **Storage.** Autosave and library stay in IndexedDB through `@/lib/storage` (inside Electron's profile).
  Explicit documents are files on disk. Plan for the Tauri move: keep everything also exportable (§16).

## 4. Phases (Electron)

| Phase | Name                    | Output                                                                                                          | Exit check                                                                               |
| ----- | ----------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| D0    | Foundation (web repo)   | `src/platform/` port + `DesktopBridge` + web adapter, `VITE_TARGET=desktop` build, file format v1               | Unit + E2E green; guard test for platform imports                                        |
| D1    | Hardened shell skeleton | `apps/desktop` Electron app loading `app://`, all §5.2 settings on, fuses set                                   | Security config tests green; app opens the editor on all 3 OS                            |
| D2    | Shell MVP               | Native Open / Save / Save As / Recent, unsaved-changes prompt, single instance, window state                    | Playwright Electron E2E green on all 3 OS                                                |
| D3    | OS integration          | `.fateboard` file association, `fateboard://` deep link, native menus, drag-and-drop, dark mode, crash recovery | Double-click a file opens it on all 3 OS (clean VMs)                                     |
| D4    | Security review         | Threat model, IPC review, file parser fuzzing, `/security-review`, Electronegativity scan                       | §5 checklist 100 %; no high/critical in scans                                            |
| D5    | Release pipeline        | CI matrix build, signing, notarization, checksums, SBOM, provenance, update feeds, `releases.json`              | Tag on the `beta` channel gives signed installers for 3 OS; only manual step is approval |
| D6    | Auto-update             | `electron-updater` with `stable` / `beta`, rollback plan, enterprise switches                                   | Automated test: install N, update to N+1, file opens, settings kept, on 3 OS             |
| D7    | Download page           | `/download`, `/download/releases`, OS detection, checksums, changelog                                           | Page E2E + axe green; every asset link of the last release resolves                      |
| D8    | Beta → 1.0              | Public beta, crash/feedback loop, external pen test, docs                                                       | 2 weeks beta, no P0/P1 open, crash-free sessions ≥ 99.5 %, pen-test findings closed      |

Rough size: D0 1–2 weeks, D1 2–3 days, D2–D3 2 weeks, D4 1 week, D5–D6 1–2 weeks, D7 3–5 days, D8 2–4 weeks
(about 2 months to 1.0). `UNKNOWN - verify` against real progress after D2.

## 4a. Progress

| Phase | Status                      | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1    | **done** 2026-11-30         | Done **before D0**: `app://` serves the normal web build with a route / SPA fallback, so no web change was needed. `apps/desktop`: Electron 45.5.0, sandbox + isolation, CSP header, navigation / window / permission guards, fuses, single instance, packaged apps refuse debug switches. 64 unit + 8 Electron E2E tests + a packaged-app smoke (fuses, launch, debug refusal); dev / test runs use their own profile and (macOS) a mock keychain; crash recovery (page reload, max 3 / min) and main-process error logging; ESLint + coverage ≥ 90 % + `pnpm audit` + Electron-support check in CI; own Claude setup in `apps/desktop/.claude/` (skills, agents, rules, hooks); `Desktop CI` (3 OS, not required yet, first run pending) |
| D0    | **done** 2026-12-01; tests since 2026-12-02 (`platform.test.ts`) | `apps/web/src/platform/`: `DesktopBridge` (bridge.ts), `Platform` port, web + desktop adapters, picked **at run time** from `window.fateboard` (the desktop loads the same web build; no `VITE_TARGET` build). Open / Save / Save As, autosave dirty flag, menu commands and OS-opened files go through it. Fonts bundled (task 3). |
| D2    | **done** 2026-12-01; tests since 2026-12-02 (`ipc`, `files`, `windowState` unit tests; E2E `bridge.spec.ts`) | Sandboxed preload (`src/preload/preload.ts`, named bridge functions only), `ipcMain.handle` handlers with a sender check and input validation (`src/main/ipc.ts`), atomic writes, recent list, Save in place only to paths the user picked (`files.ts`), unsaved-changes prompt on close, single instance opens the file, window state (`windowState.ts`). E2E `e2e/bridge.spec.ts`. |
| D3    | **done** 2026-12-01; crash recovery tested since 2026-12-02 (`recovery.test.ts`, E2E `recovery.spec.ts`); 16 / 16 Electron E2E pass on macOS 2026-12-03. First Windows / Linux CI run 2026-12-04: the keychain E2E check could never see the app (Playwright adds the switch), moved to `config.test.ts` (BUG-309, now 15 E2E); Linux only: the crashed page never finished its core dump on the runner (`systemd-coredump`), so nothing reloaded; the Linux E2E step now runs without core dumps (BUG-310). 15 / 15 Electron E2E pass on macOS, Windows and Linux CI 2026-12-04 (Desktop CI run 47382364043) | `.fateboard` file association (`electron-builder.yml`), macOS `open-file` + argv on Windows / Linux, native File menu (New, Open…, Open Recent on macOS, Save, Save As…) sending command ids the page runs. Drag a file onto the window: handled by the web page the app loads (`useBoardFiles`: a `.fateboard` opens, pictures / PDF / PSD import; web E2E `outside-files.spec.ts`). Not done: `fateboard://` deep link, **deferred** (2026-12-03): no action needs it yet (nothing to share without the backend); §5.3 asks for an allow list of actions first. Dark mode follows the OS: `UNKNOWN - verify` in the app. |
| Local AI | **done** 2026-12-03 | Bridge method `askLocalAi({ system, prompt, schema })` → `{ ok, value }` or `{ ok: false, error: { code, message } }` (codes: bad-request, busy, not-installed, not-running, no-model, timeout, failed). `src/main/localAi.ts`: validation with size limits, fixed address and model, one request at a time, starts Ollama when needed and stops it on quit if it started it. Unit tests `localAi.test.ts`, E2E (bad request) in `bridge.spec.ts`. First user: the web `StudioDescribe.tsx`. Not done: model choice, download of the model from the app; checked on macOS only |
| D4    | **in progress** 2026-12-08 | Review and threat model in §5.6. S1, S2, S5 fixed; S6, S7 partly; S4 changed, not verified signed; S3, S8 open. |
| D5    | **unsigned part done** 2026-12-08 | `.github/workflows/desktop-release.yml`: on a `v*` tag (also by hand, and on PRs that change packaging) checks, installers for 3 OS, packaged smoke, `SHA256SUMS`, `releases.json` (`scripts/release-manifest.mjs`), CycloneDX SBOM, provenance; one workflow artifact, nothing published. Left (needs certificates): signing, notarization, the `release` environment, the GitHub Release, update feeds, install tests. Checked locally on macOS only; the universal installers are ~240 MB, over the §7 budget of 150 MB (arm64 alone: 142 MB): owner. |

**Separation rule (owner, 2026-11-30): web and desktop never mix.** `apps/desktop` is its own workspace package (no dependency on the `fateboard` package) and
consumes only the web **build output** (`scripts/copy-web.mjs`); `apps/web` has no Electron code, dependency
or config. Enforced by `apps/desktop/src/main/__tests__/separation.test.ts`. The only planned web-side piece is
the shell-neutral `src/platform/` port (D0), which never imports Electron.

## 5. Security

### 5.1 Threat model (shared; write `docs/THREAT_MODEL.md` in D4, STRIDE per entry point)

Entry points: files opened by the user (`.fateboard`, SVG, images, JSON), deep links, the updater, IPC from the
page to the main process, dependencies (npm), Chromium itself, the build / release pipeline, pasted content.

### 5.2 Electron hardening (D1, each item has a config test)

- [ ] `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true` on every window;
      `app.enableSandbox()` before ready.
- [ ] **Load only bundled files** through a custom `app://fateboard` protocol (`protocol.handle`), never
      `file://` and never a remote URL. Path traversal in the protocol handler is rejected (unit test).
- [ ] **Strict CSP** header from the protocol handler: `default-src 'self'`, no `unsafe-eval`, `connect-src`
      only our API / update host. Test fails if it gets weaker.
- [ ] **Navigation locked**: `will-navigate` and `will-redirect` blocked; `setWindowOpenHandler` denies all
      and opens allow-listed `https:` / `mailto:` links with `shell.openExternal` after URL parsing.
- [ ] **Permissions denied by default** (`setPermissionRequestHandler` / `setPermissionCheckHandler`); allow
      only what the editor uses (clipboard, maybe fullscreen), each one listed and tested.
- [ ] **IPC**: `ipcMain.handle` only (no `sendSync`), every handler checks `event.senderFrame.url` is our
      `app://` origin, validates input with a schema (types, size caps), returns typed errors. The preload
      exposes named functions only, never `ipcRenderer` itself.
- [ ] **Path safety**: only paths picked in a native dialog or from our recent-files list; reject `..`, symlink
      escapes, device and UNC paths.
- [ ] **Electron fuses** (`@electron/fuses`, set at package time, verified in CI): `RunAsNode` off,
      `EnableNodeOptionsEnvironmentVariable` off, `EnableNodeCliInspectArguments` off,
      `EnableEmbeddedAsarIntegrityValidation` on, `OnlyLoadAppFromAsar` on, `EnableCookieEncryption` on.
- [ ] **Secrets** in `safeStorage` (OS keychain backed), never in IndexedDB or plain files.
- [ ] **Stay on a supported Electron major** (Electron supports the latest 3 majors). Upgrade at least every
      8 weeks and within days of a Chromium security release. A CI check warns when the pinned Electron is
      out of support.
- [ ] macOS hardened runtime with minimal entitlements; Windows per-user install without admin.

### 5.3 File handling (shared)

- Schema validation with size and depth limits for `.fateboard` / JSON; SVG sanitised (no scripts, external
  refs, `foreignObject`); property-based / fuzz tests (fast-check) for parsers and the deep-link parser.
- Deep links (`fateboard://`) use an allow list of actions; none can write or delete without a user dialog.
- Atomic saves: temp file → fsync → rename, keep a `.bak`. No corrupt file on crash or power loss.

### 5.4 Supply chain and release (shared)

- [ ] Exact versions, committed lockfiles; Dependabot / Renovate for npm and Actions; Actions pinned by SHA.
- [ ] CI scans: `pnpm audit` / OSV-Scanner, CodeQL, secret scanning + push protection, Electronegativity
      (Electron misconfiguration scanner). High/critical blocks a release.
- [ ] SBOM (CycloneDX) and build provenance attestation (`actions/attest-build-provenance`) per installer.
- [ ] Signing material only in a GitHub environment `release` with required reviewers; never in PR or fork
      builds. Key backup and rotation plan written before 1.0.
- [ ] `SECURITY.md` (reporting, response times, supported versions). External pen test before 1.0.

### 5.5 Privacy (shared)

- Crash reports and telemetry opt-in, scrubbed (no board content, no user paths), with an enterprise policy
  switch. The privacy page lists what the update check sends (version, OS, arch, channel).

### 5.6 D4 review (2026-12-08, `main` 5358d44)

Hand review of `apps/desktop/src` and the file openers in `apps/web/src`. No critical issue found. **D4 is not done.**

Threat model (STRIDE, short form):

| Entry point | Main threat | In place | Gap |
| --- | --- | --- | --- |
| Opened files | crash / out of memory, tracking by remote refs | remote refs dropped (BUG-160); size limits for picture, SVG, PDF, PSD | S1, S6 |
| Page → main (IPC) | a compromised page writes files or opens programs | sender check, `handle` only, paths only from this session | S2, S8 |
| Navigation, links, permissions | leaving `app://`, remote code | CSP `connect-src 'self'`, navigation and window guards, deny by default | S8 |
| Local MCP server | web page or other program draws or reads the board | off by default, 127.0.0.1, 192-bit key, Origin and Host checks, input bounded | S3 |
| Local AI (Ollama) | page picks address, model or program | all fixed in main; size limits; no shell | none found; another program on port 11434 would receive the prompts (accepted: same computer) |
| Packaged binary | debugger, swapped code | fuses, asar integrity, debug switches refused | S4 (and unsigned until D5) |
| Dependencies, pipeline | vulnerable or swapped package | exact versions, trust policy, audit, Actions pinned by SHA, Dependabot | S5, S7; BUG-305 |
| Chromium | known engine bugs | sandbox, support check in CI | S5 |
| Updater, deep links | not built yet | n/a | review with D6 |

Findings:

| ID | Severity | Finding | Fix |
| --- | --- | --- | --- |
| S1 | Medium | `.fateboard` unpacking has no limit on size or entry count (`apps/web/src/lib/fileFormat/zip.ts` `readZip`): verified, a 1 MB file unpacks to 1 GB. Web and desktop. | Cap the unpacked total and entry count, stop while streaming. Needs an owner limit (BUG-161 gave saved projects none). **Fixed 2026-12-08:** `readZip` stops past 1 GiB unpacked or 10 000 entries. |
| S2 | Medium | Save writes in place to **any** file opened this session, pictures and JSON included (`ipc.ts` `remember` / `known`): verified, a save request replaced an opened `.png`. The web page does not ask for this today; a compromised page could. | Allow in-place writes only for `.fateboard` paths. **Fixed 2026-12-08:** only `.fateboard` paths are written in place. |
| S3 | Low | The MCP key is stored in plain text in `mcp.json` (§5.2 asks for `safeStorage`). | Encrypt with `safeStorage`. Open: `safeStorage` uses the OS keychain (a prompt on unsigned macOS builds): owner. |
| S4 | Low | macOS uses electron-builder's default entitlements (unsigned executable memory, no library validation); §5.2 asks for minimal. No microphone entitlement: **UNKNOWN - verify** the mic works in a signed build. | Own entitlements file, with D5. **Changed 2026-12-08:** `build/entitlements.mac.plist` (JIT and microphone only). **UNKNOWN - verify** in a signed build that the app starts and the mic works. |
| S5 | Low | Electron 45.5.0; 45.6.1 (2026-12-03) backports Chromium, V8 and Skia fixes. | `desktop-electron-upgrade`. **Fixed 2026-12-08:** Electron 45.6.1. |
| S6 | Low | §5.3 gaps: save has no fsync or `.bak`; no depth limit for JSON; no fuzz tests; UNC / device paths not rejected. | One task. **Partly fixed 2026-12-08:** fsync, `.bak`, depth limit 500, device paths refused, seeded fuzz test of the board opener. Left: UNC paths (refusing them would stop boards on network shares: owner), fast-check (new dependency: owner). |
| S7 | Low | No `SECURITY.md`. CodeQL and secret scanning: **UNKNOWN - verify** in the GitHub settings. | Add the file; owner checks settings. **Partly fixed 2026-12-08:** `SECURITY.md` added. Owner: turn on private vulnerability reporting (off on 2026-12-08); check CodeQL and secret scanning. |
| S8 | Info | A compromised page could send data out through an `https:` link opened in the system browser (no click needed). | Accepted risk or require a user gesture: owner. Open: owner. |

Not run: Electronegativity (needs a new tool download: owner), `/security-review`. After the fixes: Electron E2E 15 / 15
on macOS (one crash-recovery failure under load, 3 / 3 on repeat); `package:dir` builds, packaged smoke **not run** (a
Fateboard app was already open).

## 6. Reliability (shared)

- Crash recovery from autosave (kill mid-edit → restart → restore offered); unsaved-changes prompt on close,
  quit, OS shutdown and before an update restart.
- Single instance: a second launch with a file sends it to the running app.
- Large files: progress UI over 5 MB; file I/O in the main process off the page thread, sent as `ArrayBuffer`.
- Errors: existing rule (actions never throw to React) + main-process `uncaughtException` / renderer
  `render-process-gone` handlers that log locally (rotated, 5 × 5 MB) and offer an opt-in report.

## 7. Performance budgets (Electron; regression = failed build)

| Metric                         | Budget                      | How measured                                       |
| ------------------------------ | --------------------------- | -------------------------------------------------- |
| Installer size                 | ≤ 150 MB per OS             | CI artifact size check                             |
| Cold start to editor ready     | ≤ 2 s (mid-range laptop)    | process start → `editor-ready` performance mark    |
| Idle memory, empty board       | ≤ 400 MB (all processes)    | `app.getAppMetrics()` after 30 s idle              |
| 1 500-object board, pan / zoom | ≥ 50 fps (≤ 20 ms frame)    | existing many-objects spec run in the Electron app |
| Open / save 20 MB `.fateboard` | ≤ 2 s / ≤ 1 s               | Electron E2E with fixture                          |
| Update apply                   | no UI freeze; restart ≤ 5 s | update E2E                                         |

- Apply [PERFORMANCE_AUDIT.md](PERFORMANCE_AUDIT.md) to canvas / storage changes (unchanged rule).
- Lazy-load heavy areas (video export, Character Studio, paper.js); bundle main + preload with esbuild; ship
  only production deps inside the ASAR; no hidden extra windows.
- Few, batched IPC calls; binary as `ArrayBuffer`, never base64.

## 8. Testing (Electron)

| Layer                         | Tool                                                   | What it covers                                                              | Runs                       |
| ----------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------- | -------------------------- |
| Unit (web)                    | Vitest (existing)                                      | `src/platform/*` with a fake bridge; menu ↔ command mapping                 | every PR                   |
| **Bridge contract tests**     | Vitest                                                 | One suite run against web adapter, Electron bridge (and later Tauri bridge) | every PR                   |
| Unit (main process)           | Vitest, `// @vitest-environment node`                  | IPC validation, path rules, atomic write, protocol handler, security guards | every PR                   |
| Security config tests         | Vitest                                                 | webPreferences, fuses, CSP, permissions, navigation guards cannot weaken    | every PR                   |
| Fuzz / property               | fast-check                                             | file parser, SVG sanitiser, deep-link parser                                | nightly                    |
| E2E (web)                     | Playwright Chromium + Firefox (+ WebKit non-blocking)  | whole editor                                                                | every PR                   |
| **E2E (desktop app)**         | Playwright `_electron.launch` on Windows, macOS, Linux | open/save, recent files, menus, unsaved prompt, deep link, crash recovery   | PR (Linux), nightly (3 OS) |
| Install / upgrade / uninstall | Clean VMs per OS                                       | fresh, per-user + per-machine (MSI), file association, uninstall cleanup    | each release candidate     |
| **Update test**               | install N → serve N+1 feed → update                    | update applies, unsigned/altered build refused, files + settings kept       | each release candidate     |
| Performance                   | Electron perf spec                                     | §7 budgets                                                                  | nightly + release          |
| Accessibility                 | axe spec in the Electron app + screen-reader check     | WCAG 2.1 AA, menus reachable by keyboard                                    | release                    |
| Download page                 | Playwright + axe                                       | OS detection, links valid, checksums shown                                  | PRs touching it            |

Manual release checklist (in `docs/RELEASING.md`): open 5 real boards from older versions, file association,
deep link, update from previous stable, offline start, high-DPI + multi-monitor, pen tablet on Windows / macOS.
Coverage: keep the current ratchet; `src/platform/` and `apps/desktop/src` ≥ 90 % lines.

## 9. Release pipeline (Electron)

- **One version** (SemVer), source `apps/desktop/package.json`; guard test that `releases.json` and the
  installer metadata agree. Changelog from conventional commits (release-please or changesets), edited by a
  human.
- **Channels** `beta` (`1.2.0-beta.1`) and `stable`; `electron-updater` `channel` + `allowPrerelease`.
- **Workflow** `.github/workflows/desktop-release.yml` (own pipeline, like `web-ci.yml`):

```
tag v* ─▶ build matrix (windows-latest, macos-latest [universal], ubuntu-22.04)
       ─▶ unit + main-process tests + Electron E2E smoke
       ─▶ package unsigned ─▶ install / update tests on clean VMs
       ─▶ ⏸ environment "release" (required reviewer)
       ─▶ sign (Windows) · sign + notarize + staple (macOS) · GPG-sign SHA256SUMS (Linux)
       ─▶ verify fuses + ASAR integrity on the signed output
       ─▶ SBOM + provenance attestation
       ─▶ GitHub Release (draft → published): installers, latest*.yml feeds, SHA256SUMS(.asc)
       ─▶ write releases.json ─▶ trigger web deploy so /download shows the new version
```

- Update facts to remember: macOS auto-update needs the signed `.zip` next to the `.dmg`; on Linux only
  `.AppImage` self-updates (`.deb` / `.rpm` update through a package repo, later); on Windows the NSIS build
  self-updates, the MSI is for admins who manage updates themselves.
- **Rollback**: never delete a version; publish N+1 that equals N-1, mark the bad one `yanked` in
  `releases.json`. **Staged rollout** after 1.0 via `stagingPercentage` in the feed, watch crash rate 48 h.

## 10. Download page and version history (shared)

Lives in `apps/web` as normal pre-rendered routes; it does not care which shell built the files.

- **`/download`**: detects OS and CPU (`navigator.userAgentData`, UA fallback); one primary button, other
  systems and formats below; version, date, size, system requirements, checksum + verification guide link.
- **`/download/releases`**: every version newest first: version, date, channel badge, Markdown changelog,
  per-OS assets with size + SHA-256, `yanked` note. Channel filter; anchors like `#v1.2.0`.
- **Data**: static `releases.json` written by the release workflow, read at **build time** (static page, no
  GitHub API rate limits). Schema versioned and unit-tested. The `shell` field lets the page explain the
  Electron → Tauri switch in the history.

```json
{
    "schema": 1,
    "releases": [
        {
            "version": "1.2.0",
            "channel": "stable",
            "shell": "electron",
            "date": "2027-02-01",
            "yanked": false,
            "notes": "## Added\n- …",
            "minOs": { "windows": "10", "macos": "11", "linux": "glibc 2.35" },
            "assets": [
                {
                    "os": "windows",
                    "arch": "x64",
                    "kind": "nsis",
                    "url": "…",
                    "size": 98123456,
                    "sha256": "…"
                }
            ]
        }
    ]
}
```

- Verification guide (SHA-256 per OS, GPG for Linux); enterprise section (MSI, silent flags, policy docs).

## 11. Enterprise features (shared)

- Silent install: MSI `msiexec /i … /qn`, NSIS `/S`; macOS `.pkg` for MDM (Jamf, Intune); Linux `.deb` /
  `.rpm`, later an apt / rpm repository.
- Read-only policy: `autoUpdate`, `updateUrl` (internal mirror), `telemetry`, `channel`; Windows registry
  `HKLM\Software\Policies\Fateboard`, macOS managed preferences, Linux `/etc/fateboard/policy.json`. One
  parser, unit-tested, same keys in both shells.
- System proxy respected (Electron `session` uses it by default; `UNKNOWN - verify` for the updater).
- Support policy before 1.0: Windows 10 22H2+ / 11, last 3 macOS versions, Ubuntu LTS 22.04+ / current
  Fedora; latest stable + previous minor get security fixes. Full offline use (local-first).

## 12. Agentic flow (shared)

Uses the existing workflow (AGENT_WORKFLOW.md); adds only what desktop needs.

| Step               | Who / what                                                                                             | Output                          |
| ------------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------- |
| 1. Plan a phase    | `fate-architect`, given this doc section + touched areas                                               | Task list, files, tests, risks  |
| 2. Approval        | Owner                                                                                                  | Decisions in DECISIONS.md       |
| 3. Build each task | `fate-task` (one task per session, test first)                                                         | Small PR, docs updated          |
| 4. Review          | `fate-reviewer` + `fate-verifier` with the changed files                                               | Findings fixed before merge     |
| 5. Security pass   | `/security-review` on PRs touching `apps/desktop*/**`, `src/platform/**`, CSP, fuses, release workflow | Findings fixed or logged        |
| 6. Performance     | `fate-perf` when canvas / storage / IPC / bundling changes                                             | §7 budgets checked              |
| 7. Ship            | `fate-ship` → PR → CI                                                                                  | Merged PR                       |
| 8. Release         | `fate-release` (new): bump, changelog draft, release PR, `releases.json` check                         | Tag; **human** approves signing |

Built 2026-11-30 in `apps/desktop/.claude/` (its own setup, nothing shared with the web `.claude/`): skills
`desktop-task`, `desktop-ipc`, `desktop-electron-upgrade`; agents `desktop-architect`, `desktop-reviewer`,
`desktop-security`, `desktop-verifier`; path rules; guard / post-edit / stop-check hooks (list in
`apps/desktop/CLAUDE.md`). Originally planned: `.claude/rules/desktop.md` for `apps/desktop*/**` and `src/platform/**`
(§3 + §5 rules); `fate-release` skill + `docs/RELEASING.md` (D5); guard tests in `scripts/guardrails/`
(no shell import outside `src/platform/`, security config not weakened, versions match). Agents never hold
signing keys and never approve the `release` environment.

## 13. Done means (Electron 1.0)

- [ ] Signed, notarized installers for Windows, macOS (universal), Linux from CI.
- [ ] Update N → N+1 tested automatically on 3 OS; tampered build refused.
- [ ] §5 checklist complete, pen-test findings closed, `SECURITY.md` published.
- [ ] §7 budgets met and enforced in CI; Electron E2E green on 3 OS.
- [ ] `/download` and `/download/releases` live with SHA-256 for every asset.
- [ ] `docs/RELEASING.md`, `docs/THREAT_MODEL.md`, privacy page, enterprise policy docs written.

---

# Part B: Tauri 2 (later)

## 14. When to switch (all must be true)

Do not switch on a date; switch when a reason and the readiness checks both hold.

**A reason** (at least one): a mobile / iPad app is being built and one shell for all is wanted; users or
enterprises push back on installer size or memory; Electron upkeep (8-weekly upgrades) costs too much.

**Readiness** (all):

1. WebKit E2E (§2 item 4) green and blocking in CI for 3 months.
2. A Tauri spike on macOS and Linux meets the Tauri budgets in §17 on the 1 500-object board, video export
   (WebCodecs or the MediaRecorder fallback), paper.js boolean ops, IME text, fonts, pen pressure.
3. Bridge contract tests (§8) pass against a Tauri bridge.
4. Storage migration (§16) tested on real user profiles.

If the spike fails, stay on Electron and record why in DECISIONS.md; the plan loses nothing.

## 15. What we do now so the switch stays cheap

- `DesktopBridge` stays shell-neutral (§3); review rejects Electron-only shapes (event objects, Node `Buffer`,
  `remote`, `webContents` in the page).
- Main-process logic is kept in pure TS modules (path rules, policy parser, recent files, format migration)
  that take plain inputs, so their **tests** become the spec the Rust port must pass (same fixtures, same
  expected outputs).
- No Chromium-only web APIs without a fallback and a WebKit test (the non-blocking WebKit job flags them).
- Same app identity everywhere: bundle id / app user model id, `.fateboard` association, `fateboard://`
  scheme, install folder names. Tauri reuses them so the OS sees the same app.
- Same certificates and signing setup; the release pipeline has a `shell` input so one workflow builds both.

## 16. Migration plan (Electron → Tauri)

| Step | What                                                                                                                                                                                                                                                                                                        | Exit check                                                                |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| T1   | `apps/desktop-tauri/` with Rust commands implementing `DesktopBridge`; capabilities least-privilege, strict CSP                                                                                                                                                                                             | Bridge contract tests + ported main-process tests pass                    |
| T2   | Same E2E flows via WebdriverIO + `tauri-driver` (Windows, Linux); macOS by checklist (`UNKNOWN - verify` driver support then)                                                                                                                                                                               | Desktop E2E green                                                         |
| T3   | **Data handover.** IndexedDB in Electron's Chromium profile cannot be read by WebKit, so a **bridge Electron release** exports autosave, library, settings and recent files to a versioned JSON bundle in the app data folder; Tauri imports it on first run and keeps the bundle until import is confirmed | Tested on copies of real profiles; nothing lost; re-run safe              |
| T4   | Tauri builds on the **beta** channel only, side by side with Electron stable                                                                                                                                                                                                                                | 4 weeks beta, crash-free ≥ 99.5 %, budgets met                            |
| T5   | **Update handover.** The last Electron stable update downloads and launches the signed Tauri installer (checksum + signature verified), which replaces the Electron app and keeps file associations                                                                                                         | Install Electron N → update → Tauri N+1 runs with user data, on 3 OS      |
| T6   | Electron kept for security fixes only for 3 months (enterprise MSI users), then end-of-life notice on the download page                                                                                                                                                                                     | `releases.json` marks the last Electron version; page explains the switch |

## 17. Tauri specifics (when Part B starts)

- Security: capabilities snapshot-tested, no generic `fs` scope (own commands only), `cargo audit` +
  `cargo deny` in CI, updater keypair in the `release` environment with an offline backup.
- Testing: `cargo test` for commands, `cargo-fuzz` for the Rust file parser, WebKit Playwright project blocking.
- Budgets: installer ≤ 20 MB, cold start ≤ 1.5 s, idle memory ≤ 250 MB, same fps / file targets as §7.
- Updates: Tauri updater with static `latest.json` per channel; `releases.json` and the download page do not
  change shape.

## 18. Owner decisions still open

**Answered 2026-12-03** (owner: "not production right now, just for testing; when everything goes fine we will do
these things"): builds stay **unsigned test builds** for now: no Apple Developer Program, no Windows signing yet
(items 2 and the signing part of D5 wait). Order of work: finish D0–D3 → D4 security review → D5 release workflow,
unsigned first (signing steps added later, behind the `release` environment). Defaults until said otherwise: GitHub
Releases for hosting (item 3), AppImage + deb + rpm as configured (item 5). File format (item 1) was answered by Q17
(zip container, 2026-12-01).


1. **File format** (Q17): versioned JSON vs zip container. Needed before Electron 1.0.
2. **Accounts / budget**: Apple Developer Program, Windows code-signing option, pen test, CDN later.
3. **Hosting**: GitHub Releases (start) vs own CDN (R2 / S3).
4. **Telemetry / crash reports**: service choice (Sentry self-hosted, Sentry cloud, none); opt-in either way.
5. **Linux formats** at 1.0: AppImage + deb + rpm; Flatpak / Snap later?
6. **Pricing / licence**: free, paid or enterprise keys (changes the download page and updater).
