import React, { useEffect, useRef, useState } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Plus, SquareTerminal, Trash2 } from 'lucide-react'
import { currentTheme, terminalTheme, useTheme } from '../theme'
import '@xterm/xterm/css/xterm.css'

interface TermSession {
  id: string
  name: string
}

interface Props {
  cwd: string | null
  height?: number
  hidden?: boolean
}

export default function TerminalPanel({ cwd, height, hidden }: Props) {
  const [sessions, setSessions] = useState<TermSession[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const instances = useRef<Map<string, { xterm: XTerm; fit: FitAddon; observer: ResizeObserver }>>(new Map())
  const theme = useTheme()

  function createSession() {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15)
    setSessions(prev => [...prev, { id, name: 'shell' }])
    setActiveId(id)
    // Spawn after render
    setTimeout(() => spawnTerminal(id), 50)
  }

  async function spawnTerminal(id: string) {
    const el = document.getElementById(`xterm-${id}`)
    if (!el) return

    const xterm = new XTerm({
      theme: terminalTheme(currentTheme()),
      fontFamily: '"JetBrains Mono", Menlo, Consolas, "Courier New", monospace',
      fontSize: 12.5,
      lineHeight: 1.4,
      cursorBlink: true,
      scrollback: 5000,
    })

    const fit = new FitAddon()
    xterm.loadAddon(fit)
    xterm.loadAddon(new WebLinksAddon())
    xterm.open(el)
    fit.fit()

    // Resize observer (skipped while the panel is hidden)
    const observer = new ResizeObserver(() => {
      if (!el.offsetHeight) return
      fit.fit()
      const { cols, rows } = xterm
      window.api.terminalResize(id, cols, rows)
    })
    instances.current.set(id, { xterm, fit, observer })

    const shell = await window.api.terminalCreate(id, cwd || '')
    if (typeof shell === 'string' && shell && shell !== id) {
      setSessions(prev => prev.map(s => s.id === id ? { ...s, name: shell } : s))
    }

    window.api.onTerminalData(id, data => xterm.write(data))
    window.api.onTerminalExit(id, () => {
      xterm.write('\r\n\x1b[31m[Process exited]\x1b[0m\r\n')
    })

    xterm.onData(data => window.api.terminalWrite(id, data))
    observer.observe(el)
  }

  function disposeSession(id: string) {
    window.api.terminalKill(id)
    window.api.offTerminalData(id)
    const instance = instances.current.get(id)
    instance?.observer.disconnect()
    instance?.xterm.dispose()
    instances.current.delete(id)
  }

  function killSession(id: string) {
    disposeSession(id)
    setSessions(prev => {
      const next = prev.filter(s => s.id !== id)
      if (id === activeId) setActiveId(next.length > 0 ? next[next.length - 1].id : null)
      return next
    })
  }

  useEffect(() => {
    instances.current.forEach(({ xterm }) => { xterm.options.theme = terminalTheme(theme) })
  }, [theme])

  // Refit the visible session
  useEffect(() => {
    if (activeId && !hidden) {
      setTimeout(() => instances.current.get(activeId)?.fit.fit(), 30)
    }
  }, [activeId, sessions.length, hidden])

  // "New Terminal" from the application menu
  useEffect(() => {
    window.addEventListener('terminal-new', createSession)
    return () => window.removeEventListener('terminal-new', createSession)
  }, [cwd])

  // Create first session on mount and cleanup on unmount
  useEffect(() => {
    createSession()
    return () => {
      Array.from(instances.current.keys()).forEach(disposeSession)
    }
  }, [])

  return (
    <div className="terminal-panel" style={{ height, display: hidden ? 'none' : 'flex' }}>
      <div className="panel-bar terminal-header">
        <strong>Terminal</strong>
        <button className="icon-btn push-right" onClick={createSession} aria-label="New terminal" title="New terminal">
          <Plus size={14} strokeWidth={1.8} />
        </button>
      </div>
      <div className="terminal-main">
        <div className="terminal-body" ref={containerRef}>
          {sessions.map(s => (
            <div
              key={s.id}
              id={`xterm-${s.id}`}
              className="terminal-xterm"
              style={{ display: s.id === activeId ? 'block' : 'none' }}
            />
          ))}
        </div>
        <ul className="terminal-sessions" aria-label="Terminal sessions">
          {sessions.map(s => (
            <li key={s.id} className={s.id === activeId ? 'is-active' : ''}>
              <button className="terminal-session" aria-pressed={s.id === activeId} onClick={() => setActiveId(s.id)}>
                <SquareTerminal size={14} strokeWidth={1.6} />
                <span>{s.name}</span>
              </button>
              <button className="icon-btn terminal-kill" onClick={() => killSession(s.id)} aria-label={`Kill ${s.name}`} title="Kill session">
                <Trash2 size={12} strokeWidth={1.8} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
