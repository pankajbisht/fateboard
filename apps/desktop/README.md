# apps/desktop: Fateboard desktop app (Electron)

The installable Fateboard app for Windows, macOS and Linux. It is a thin, locked-down Electron shell around
the **built** web app. Full plan, phases and status: [apps/web/docs/DESKTOP.md](../web/docs/DESKTOP.md).

## Web and desktop stay separate

- This folder is its own npm project: own `package.json`, `package-lock.json`, `node_modules`, `.nvmrc`, CI
  pipeline (`.github/workflows/desktop-ci.yml`).
- It uses only the web app's **build output** (`apps/web/dist`), copied into `renderer/` by
  `npm run web:copy`. It never imports web source, and `apps/web` never imports Electron.
- `src/main/__tests__/separation.test.ts` fails if either rule is broken.

## Requirements

Node 26.13.0 (`.nvmrc`). First `npm ci` here; Electron downloads its binary on the first run.
npm reviews install scripts: only `esbuild` is approved (`allowScripts` in `package.json`).

## Commands (run in `apps/desktop`)

| Task                    | Command                                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Build the web app first | in `apps/web`: `VITE_GA_ID= npm run build` (analytics off for desktop)                                                                    |
| Copy the web build      | `npm run web:copy` (or `FATEBOARD_WEB_DIST=/path/to/dist npm run web:copy`)                                                               |
| Run the app             | `npm start` (bundles `src/main` with esbuild, then starts Electron)                                                                       |
| All checks              | `npm run check` = `lint` + `type-check` + `format:check` + `test:coverage` (thresholds in `vitest.config.ts`)                             |
| Security checks         | `npm run audit` (high / critical fail), `npm run electron:support` (Electron major still supported)                                       |
| E2E (real Electron app) | `npm run e2e` (needs `web:copy` + `build`)                                                                                                |
| Package (unsigned)      | `npm run package:dir` (folder) or `npm run package` (installers); `CSC_IDENTITY_AUTO_DISCOVERY=false` on a Mac without a signing identity |
| Check the packaged app  | `npm run smoke:packaged` (after packaging): fuses, starts, exits on debug switches. Close any open Fateboard first                        |

Profiles: unpacked runs (`npm start`) use `<appData>/Fateboard-dev`, E2E a fresh temp folder, so they never
touch the installed app's data or its single-instance lock. On macOS unpacked runs use a mock keychain (no
"Safe Storage" prompt); the packaged unsigned app still asks until it is signed (D5).

Output: `dist/` (main process), `renderer/` (copied web build), `release/` (packaged app). All git-ignored.

## Layout

```
src/main/
  main.ts        app lifecycle, single instance, window; the only file that creates windows
  policy.ts      security rules as pure functions (origins, external links, permissions, webPreferences, debug switches)
  security.ts    applies policy.ts to Electron (navigation, new windows, webview, permissions)
  assets.ts      app://fateboard/<path> → file in renderer/ (traversal-safe), content types, CSP header
  protocol.ts    registers the app:// protocol with assets.ts
  menu.ts        minimal native menu (the editor owns its shortcuts)
  recovery.ts    reload a crashed editor page, at most 3 times a minute
  __tests__/     unit tests for all of the above + config + separation guards
e2e/smoke.spec.ts     Playwright drives the real app: loads, no Node in page, sandbox, CSP, no traversal, no navigation
e2e/recovery.spec.ts  a crashed editor page is reloaded
scripts/         build.mjs (esbuild), copy-web.mjs (web build → renderer/), smoke-packaged.mjs (packaged app check)
electron-builder.yml  installers per OS + Electron fuses
```

## Security in one screen (details: DESKTOP.md §5)

- Page served from `app://fateboard` only (never `file://` or a remote URL); `..` and odd paths rejected.
- Every window: `sandbox`, `contextIsolation`, no `nodeIntegration`, no `webview`; no preload yet.
- CSP response header (no eval, no remote scripts, no analytics), `nosniff`, no referrer.
- Navigation away is blocked; `https:` / `mailto:` links open in the system browser; new windows are denied.
- Permissions denied except clipboard write, fullscreen and microphone **audio** (symmetry animation).
- Fuses: no `ELECTRON_RUN_AS_NODE`, no `NODE_OPTIONS`, no `--inspect`, ASAR-only with integrity check,
  encrypted cookies. Packaged builds also exit on Chromium `--remote-debugging-*` switches.
- Not yet: code signing, notarization, auto-update (D5–D6, secrets only in the protected `release` environment).
