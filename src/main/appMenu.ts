import type { MenuItemConstructorOptions } from 'electron'

// macOS shows the app's menu bar at the top of the screen. The renderer owns the list of
// commands (so Windows and Mac always match) and sends it here as plain data.
const ROLES = new Set(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'])

interface ItemData { label?: unknown; hint?: unknown; checked?: unknown; disabled?: unknown; role?: unknown; id?: unknown; separator?: unknown }

const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 80) : '')

/** Builds the Mac menu bar from untrusted renderer data; `run` is called with the id of the clicked item. */
export function buildMenuTemplate(menus: unknown, run: (id: string) => void): MenuItemConstructorOptions[] {
  const list = Array.isArray(menus) ? (menus as { label?: unknown; items?: unknown }[]).slice(0, 12) : []
  return [
    { role: 'appMenu' },
    ...list.map((menu): MenuItemConstructorOptions => ({
      label: text(menu.label),
      submenu: (Array.isArray(menu.items) ? (menu.items as ItemData[]).slice(0, 40) : []).map((item): MenuItemConstructorOptions => {
        if (item.separator) return { type: 'separator' }
        if (typeof item.role === 'string' && ROLES.has(item.role)) return { role: item.role as 'undo', label: text(item.label) }
        // Shortcuts are only displayed; the app handles the keys itself
        const key = /^Ctrl\+((?:Shift\+)?[A-Za-z0-9`,])$/.exec(typeof item.hint === 'string' ? item.hint : '')
        const id = text(item.id)
        return {
          label: text(item.label),
          enabled: !item.disabled,
          ...(item.checked !== undefined ? { type: 'checkbox' as const, checked: !!item.checked } : {}),
          ...(key ? { accelerator: `CmdOrCtrl+${key[1]}`, registerAccelerator: false } : {}),
          click: () => run(id),
        }
      }),
    })),
    { role: 'windowMenu' },
  ]
}
