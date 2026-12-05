import React, { useEffect, useRef, useState } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Plus, SquareTerminal, Trash2 } from 'lucide-react'
import { currentTheme, terminalTheme, useTheme } from '../theme'
import TerminalMenu, { Profile } from './TerminalMenu'
import '@xterm/xterm/css/xterm.css'

interface TermSession {
  id: string
  name: string
  /** Sessions with the same group are shown side by side */
  group: string
  profile?: string
}

interface Props {
  cwd: string | null
  height?: number
  hidden?: boolean
  onShow?: () => void
  onOpenFile?: (path: string) => void
}

const PROFILE_KEY = 'terminalProfile'
const readDefaultProfile = () => { try { return localStorage.getItem(PROFILE_KEY) || '' } catch { return '' } }

export default function TerminalPanel({ cwd, height, hidden, onShow, onOpenFile }: Props) {
  const [sessions, setSessions] = useState<TermSession[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const instances = useRef<Map<string, { xterm: XTerm; fit: FitAddon; observer: ResizeObserver }>>(new Map())
  const theme = useTheme()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [defaultProfile, setDefaultProfile] = useState(readDefaultProfile)
  const activeGroup = sessions.find(s => s.id === activeId)?.group

  function createSession(options: { profile?: string; group?: string; command?: string } = {}) {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15)
    const profile = options.profile || readDefaultProfile() || undefined
    const session = { id, name: 'shell', group: options.group ?? id, profile }
    setSessions(prev => {
      // A split goes right after the sessions it shares a view with
      const last = prev.map(s => s.group).lastIndexOf(session.group)
      return last < 0 ? [...prev, session] : [...prev.slice(0, last + 1), session, ...prev.slice(last + 1)]
    })
    setActiveId(id)
    // Spawn after render
    setTimeout(() => spawnTerminal(id, profile, options.command), 50)
  }

  function splitSession(profile?: string) {
    const active = sessions.find(s => s.id === activeId)
    createSession({ profile: profile ?? active?.profile, group: active?.group })
  }

  function chooseDefault(id: string) {
    try { localStorage.setItem(PROFILE_KEY, id) } catch {}
    setDefaultProfile(id)
  }

  const packagePath = cwd ? `${cwd.replace(/[\\/]$/, '')}/package.json` : null

  async function loadScripts(): Promise<string[] | null> {
    if (!packagePath) return null
    try {
      const text = await (window.api as any).readFile(packagePath)
      if (!text) return null
      // Names are typed into a shell, so anything unusual is left out
      return Object.keys(JSON.parse(text).scripts ?? {}).filter(name => /^[\w:.-]+$/.test(name))
    } catch {
      return null
    }
  }

  async function spawnTerminal(id: string, profile?: string, command?: string) {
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

    let shell: unknown
    try {
      shell = await (window.api as any).terminalCreate(id, cwd || '', profile)
    } catch (error) {
      xterm.write(`\x1b[31mCould not start this shell: ${(error as Error).message}\x1b[0m\r\n`)
      return
    }
    if (typeof shell === 'string' && shell && shell !== id) {
      setSessions(prev => prev.map(s => s.id === id ? { ...s, name: shell } : s))
    }

    window.api.onTerminalData(id, data => xterm.write(data))
    window.api.onTerminalExit(id, () => {
      xterm.write('\r\n\x1b[31m[Process exited]\x1b[0m\r\n')
    })

    xterm.onData(data => window.api.terminalWrite(id, data))
    observer.observe(el)
    if (command) window.api.terminalWrite(id, `${command}\r`)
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
      if (id === activeId) {
        // Stay in the same split view when one of its panes is closed
        const group = prev.find(s => s.id === id)?.group
        const neighbor = next.filter(s => s.group === group).pop() ?? next[next.length - 1]
        setActiveId(neighbor?.id ?? null)
      }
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

  useEffect(() => {
    ;(window.api as any).terminalProfiles?.()?.then((list: Profile[] | null) => setProfiles(list ?? []))
  }, [])

  // Ctrl+Shift+` opens a terminal, Ctrl+Shift+5 splits the current one
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!e.ctrlKey || !e.shiftKey || (e.code !== 'Backquote' && e.code !== 'Digit5')) return
      e.preventDefault()
      e.stopPropagation()
      onShow?.()
      if (e.code === 'Backquote') createSession()
      else splitSession()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  // "New Terminal" from the application menu
  useEffect(() => {
    const onNew = () => createSession()
    window.addEventListener('terminal-new', onNew)
    return () => window.removeEventListener('terminal-new', onNew)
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
        <button className="icon-btn push-right" onClick={() => createSession()} aria-label="New terminal" title="New terminal">
          <Plus size={14} strokeWidth={1.8} />
        </button>
        <TerminalMenu
          profiles={profiles}
          defaultProfile={defaultProfile}
          onNew={profile => createSession({ profile })}
          onSplit={splitSession}
          onDefault={chooseDefault}
          loadScripts={loadScripts}
          onRunScript={script => createSession({ command: `npm run ${script}` })}
          onConfigureTasks={() => { if (packagePath) onOpenFile?.(packagePath) }}
        />
      </div>
      <div className="terminal-main">
        <div className="terminal-body" ref={containerRef}>
          {sessions.map(s => (
            <div
              key={s.id}
              id={`xterm-${s.id}`}
              className="terminal-xterm"
              style={{ display: s.group === activeGroup ? 'block' : 'none' }}
              onFocus={() => setActiveId(s.id)}
            />
          ))}
        </div>
        <ul className="terminal-sessions" aria-label="Terminal sessions">
          {sessions.map((s, i) => (
            <li key={s.id} className={`${s.id === activeId ? 'is-active' : ''}${sessions[i - 1]?.group === s.group ? ' is-split' : ''}`}>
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
