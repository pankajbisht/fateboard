import type { MenuItemConstructorOptions } from 'electron';

/**
 * Native menu template. Kept minimal on purpose: the editor owns its keyboard shortcuts, and a menu
 * accelerator could take a key (Ctrl/Cmd+Z, +D, …) before the page sees it.
 * - Windows / Linux: no menu bar in a packaged app; dev builds get View (reload, devtools).
 * - macOS: the app menu (About, Hide, Quit) and Edit with cut / copy / paste / select all, which macOS needs
 *   for text fields; undo / redo stay with the editor. `UNKNOWN - verify` in D2 that editor copy / paste
 *   of shapes still works with these roles.
 * D3 (2026-12-01): a File menu whose items send editor command ids to the page (`command`), which runs the same
 * actions as its buttons; the accelerators are the editor's own Open / Save keys, so nothing runs twice.
 */
export function menuTemplate(
    platform: NodeJS.Platform,
    isPackaged: boolean,
    command: (id: string) => void = () => {},
    claude: () => void = () => {},
): MenuItemConstructorOptions[] | null {
    const file: MenuItemConstructorOptions = {
        label: 'File',
        submenu: [
            { label: 'New Board', click: () => command('file.new') },
            { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => command('file.open') },
            ...(platform === 'darwin'
                ? [
                      {
                          label: 'Open Recent',
                          role: 'recentDocuments',
                          submenu: [{ role: 'clearRecentDocuments' }],
                      } as MenuItemConstructorOptions,
                  ]
                : []),
            { type: 'separator' },
            { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => command('file.save') },
            {
                label: 'Save As…',
                accelerator: 'CmdOrCtrl+Shift+S',
                click: () => command('file.saveAs'),
            },
            { type: 'separator' },
            { label: 'Connect Claude (MCP)…', click: claude },
            ...(platform === 'darwin'
                ? []
                : [{ type: 'separator' as const }, { role: 'quit' as const }]),
        ],
    };
    const devView: MenuItemConstructorOptions[] = isPackaged
        ? []
        : [
              {
                  label: 'View',
                  submenu: [
                      { role: 'reload' },
                      { role: 'forceReload' },
                      { role: 'toggleDevTools' },
                  ],
              },
          ];

    if (platform !== 'darwin') return [file, ...devView];

    return [
        { role: 'appMenu' },
        file,
        {
            label: 'Edit',
            submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
        },
        ...devView,
        { role: 'windowMenu' },
    ];
}
