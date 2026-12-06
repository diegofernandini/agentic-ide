import React, { useEffect, useState } from 'react'
import { Check } from 'lucide-react'

export type MenuItem =
  | { label: string; run: () => void; hint?: string; checked?: boolean; disabled?: boolean; role?: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll' }
  | 'separator'

export default function MenuBar({ menus }: { menus: { label: string; items: MenuItem[] }[] }) {
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest('.menubar')) setOpen(null)
    }
    window.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', close, true)
    return () => {
      window.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', close, true)
    }
  }, [open])

  return (
    <nav className="menubar" aria-label="Application menu">
      {menus.map(menu => (
        <div key={menu.label} className="menubar-entry">
          <button
            className="menubar-title" aria-haspopup="menu" aria-expanded={open === menu.label}
            onClick={() => setOpen(open === menu.label ? null : menu.label)}
            onPointerEnter={() => { if (open) setOpen(menu.label) }}
          >
            {menu.label}
          </button>
          {open === menu.label && (
            <div className="menubar-list" role="menu">
              {menu.items.map((item, i) => item === 'separator'
                ? <hr key={i} />
                : (
                  <button
                    key={item.label} role="menuitem" className="menubar-item" disabled={item.disabled}
                    onClick={() => { setOpen(null); item.run() }}
                  >
                    <span className="menubar-check">{item.checked && <Check size={12} />}</span>
                    <span>{item.label}</span>
                    {item.hint && <kbd>{item.hint}</kbd>}
                  </button>
                ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  )
}
