---
name: desktop-ipc
description: How to add or change a desktop bridge method (IPC between the editor page and the Electron main process) safely in apps/desktop - preload, ipcMain.handle, sender check, input validation, typed errors, tests. Use when adding native features such as open / save files, recent files, menus that talk to the page, window state, updates or deep links.
---

# Add a bridge method safely

The page talks to the shell only through `window.fateboard` (a `DesktopBridge`, DESKTOP.md §3). The same
contract must later be implementable in Tauri (§15), so it stays shell-neutral.

## Contract

- Plain data only: `string`, `number`, `boolean`, `ArrayBuffer`, plain objects / arrays. No Electron types,
  `Buffer`, event objects, functions or class instances.
- Results are `{ ok: true, value } | { ok: false, error: { code, message } }`; never throw across IPC.
- Names: `namespace.verb` (`files.open`, `files.save`, `recent.list`). One channel name per method, kept in one
  constant map shared by preload and main.

## Steps

1. **Test first**: unit test for the validator and handler logic (pure module, plain inputs), plus an E2E that
   calls the method from the page (`page.evaluate(() => window.fateboard...)`).
2. **Validator** (pure): check types, string lengths, numeric ranges, byte sizes (cap file sizes), and that
   paths come from a native dialog or the recent list (never a raw path from the page). Reject unknown keys.
3. **Handler**: `ipcMain.handle(channel, async (event, raw) => …)`:
    - first line: `if (!isAppUrl(event.senderFrame?.url ?? '')) return denied();`
    - validate `raw`, then act; catch every error and return a typed error (log details in main only).
4. **Preload** (sandboxed, CommonJS bundle): `contextBridge.exposeInMainWorld('fateboard', { files: { open:
() => ipcRenderer.invoke(CH.filesOpen) } })`. Expose named functions only, never `ipcRenderer`, never a
   generic `invoke(channel)`.
5. **Window**: add `preload` to the window options; keep `SECURE_WEB_PREFERENCES` unchanged (sandbox stays on).
6. **Web side**: the matching `src/platform/desktop/` adapter is a separate web session (separation rule); write
   the contract in DESKTOP.md first so both sides agree.
7. Verify with skill `desktop-task` §5; run `desktop-security` for the first IPC method and for anything that
   touches files.

## Never

`ipcMain.on` + `event.returnValue`, `sendSync`, `remote`, `webContents.executeJavaScript` with page data,
`shell.openPath` / `openExternal` with an unchecked value, reading or writing a path the user did not pick.
