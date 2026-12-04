---
paths:
    - 'src/main/**'
    - 'src/preload/**'
---

# Electron main process and preload

Plan: ../web/docs/DESKTOP.md §3 and §5.2. Guarded by `.claude/hooks/guard.mjs` and `src/main/__tests__/`.

- Rules are pure functions (`policy.ts`, `assets.ts`) with plain inputs and unit tests; Electron wiring
  (`main.ts`, `security.ts`, `protocol.ts`) stays thin. Only `main.ts` creates windows.
- Every window: `webPreferences: { ...SECURE_WEB_PREFERENCES }` (+ `preload` from D2). Never change those values.
- Load only `APP_START_URL` (`app://fateboard/...`). Never `loadFile`, `file://`, `http(s)` or a dev server URL.
- Ordering: `registerSchemesAsPrivileged`, `setPath('userData')`, command-line switches and the debug-switch exit
  run before `ready` and before `requestSingleInstanceLock()`.
- IPC (from D2): skill `desktop-ipc`. `ipcMain.handle` only, sender check, validation, typed results.
- External links: `shell.openExternal` only after `isSafeExternalUrl`.
- Errors: catch in main, `console.error('[desktop] …')`, never an unhandled rejection; the page gets a typed error.
- Tauri later (§15): no Electron types in anything the page sees; keep logic portable.
- Never import web source or web libraries (react, fabric, zustand, `@/…`).
