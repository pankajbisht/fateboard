import type { MenuItemConstructorOptions } from 'electron';

/**
 * Native menu template. Kept minimal on purpose: the editor owns its keyboard shortcuts, and a menu
 * accelerator could take a key (Ctrl/Cmd+Z, +D, …) before the page sees it.
 * - Windows / Linux: no menu bar in a packaged app; dev builds get View (reload, devtools).
 * - macOS: the app menu (About, Hide, Quit) and Edit with cut / copy / paste / select all, which macOS needs
 *   for text fields; undo / redo stay with the editor. `UNKNOWN - verify` in D2 that editor copy / paste
 *   of shapes still works with these roles.
 * Full native menus that call editor commands come in D3 (DESKTOP.md §4).
 */
export function menuTemplate(
    platform: NodeJS.Platform,
    isPackaged: boolean,
): MenuItemConstructorOptions[] | null {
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

    if (platform !== 'darwin') return devView.length ? devView : null;

    return [
        { role: 'appMenu' },
        {
            label: 'Edit',
            submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
        },
        ...devView,
        { role: 'windowMenu' },
    ];
}
