import { describe, expect, it, vi } from 'vitest'
import { buildMenuTemplate } from './appMenu'

const sub = (t: any[], i: number) => t[i].submenu as any[]

describe('Mac menu bar', () => {
  const template = buildMenuTemplate([
    { label: 'File', items: [{ id: 'File/Save', label: 'Save', hint: 'Ctrl+S' }, { separator: true }, { id: 'File/Close', label: 'Close Tab', disabled: true }] },
    { label: 'Edit', items: [{ id: 'Edit/Copy', label: 'Copy', hint: 'Ctrl+C', role: 'copy' }, { id: 'x', label: 'Bad', role: 'quit' }] },
    { label: 'View', items: [{ id: 'View/Glass', label: 'Glass: Clear', checked: false }, { id: 'View/T', label: 'Terminal', hint: 'Ctrl+Shift+`' }] },
  ], () => {})

  it('wraps the app commands between the system app and window menus', () => {
    expect(template.map(m => m.role ?? m.label)).toEqual(['appMenu', 'File', 'Edit', 'View', 'windowMenu'])
  })

  it('shows shortcuts as Command without registering them', () => {
    const save = sub(template, 1)[0]
    expect(save.accelerator).toBe('CmdOrCtrl+S')
    expect(save.registerAccelerator).toBe(false)
    expect(sub(template, 3)[1].accelerator).toBe('CmdOrCtrl+Shift+`')
  })

  it('keeps disabled, separator and checkbox states', () => {
    expect(sub(template, 1)[1].type).toBe('separator')
    expect(sub(template, 1)[2].enabled).toBe(false)
    expect(sub(template, 3)[0]).toMatchObject({ type: 'checkbox', checked: false })
  })

  it('uses system roles only from a fixed list', () => {
    expect(sub(template, 2)[0].role).toBe('copy')
    expect(sub(template, 2)[1].role).toBeUndefined()
  })

  it('reports the id of a clicked item', () => {
    const run = vi.fn()
    buildMenuTemplate([{ label: 'File', items: [{ id: 'File/Save', label: 'Save' }] }], run)
    ;(((buildMenuTemplate([{ label: 'File', items: [{ id: 'File/Save', label: 'Save' }] }], run)[1].submenu as any[])[0]).click)()
    expect(run).toHaveBeenCalledWith('File/Save')
  })

  it('ignores malformed data', () => {
    expect(buildMenuTemplate('nope', () => {}).map(m => m.role)).toEqual(['appMenu', 'windowMenu'])
  })
})
