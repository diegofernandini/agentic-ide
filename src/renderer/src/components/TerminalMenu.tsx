import React, { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

export interface Profile { id: string; label: string }

interface Props {
  profiles: Profile[]
  defaultProfile: string
  onNew: (profile?: string) => void
  onSplit: (profile?: string) => void
  onDefault: (profile: string) => void
  /** npm scripts of the open project; null when there is no package.json */
  loadScripts: () => Promise<string[] | null>
  onRunScript: (script: string) => void
  onConfigureTasks: () => void
}

type View = 'main' | 'split' | 'default' | 'tasks'

export default function TerminalMenu(props: Props) {
  const [position, setPosition] = useState<React.CSSProperties | null>(null)
  const [view, setView] = useState<View>('main')
  const [scripts, setScripts] = useState<string[] | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const close = () => setPosition(null)

  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    if (position) return close()
    const r = e.currentTarget.getBoundingClientRect()
    setView('main')
    props.loadScripts().then(setScripts)
    // Opens upwards, like the editor this is modelled on
    setPosition({ right: window.innerWidth - r.right, bottom: window.innerHeight - r.top + 4, maxHeight: r.top - 44 })
  }

  useEffect(() => {
    if (!position) return
    const dismiss = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !rootRef.current?.contains(e.target as Node)) close()
    }
    window.addEventListener('pointerdown', dismiss, true)
    window.addEventListener('keydown', dismiss, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', dismiss, true)
      window.removeEventListener('keydown', dismiss, true)
      window.removeEventListener('resize', close)
    }
  }, [position])

  const item = (label: string, run: () => void, extra: { hint?: string; checked?: boolean; disabled?: boolean } = {}) => (
    <button key={label} role="menuitem" className="menubar-item" disabled={extra.disabled} onClick={() => { close(); run() }}>
      <span className="menubar-check">{extra.checked && <Check size={12} />}</span>
      <span>{label}</span>
      {extra.hint && <kbd>{extra.hint}</kbd>}
    </button>
  )
  const submenu = (label: string, target: View, disabled = false) => (
    <button role="menuitem" className="menubar-item" disabled={disabled} onClick={() => setView(target)}>
      <span className="menubar-check" />
      <span>{label}</span>
      <ChevronRight size={13} className="push-right" />
    </button>
  )
  const back = (label: string) => (
    <>
      <button className="menubar-item" onClick={() => setView('main')}>
        <span className="menubar-check"><ChevronLeft size={13} /></span>
        <strong>{label}</strong>
      </button>
      <hr />
    </>
  )
  const noProfiles = props.profiles.length === 0

  return (
    <div ref={rootRef}>
      <button className="icon-btn terminal-more" onClick={toggle} aria-haspopup="menu" aria-expanded={!!position} aria-label="Terminal options" title="Terminal options">
        <ChevronDown size={13} strokeWidth={1.8} />
      </button>
      {position && (
        <div className="menubar-list terminal-menu" role="menu" style={position}>
          {view === 'main' && (
            <>
              {item('New Terminal', () => props.onNew(), { hint: 'Ctrl+Shift+`' })}
              {item('Split Terminal', () => props.onSplit(), { hint: 'Ctrl+Shift+5' })}
              {!noProfiles && <hr />}
              {props.profiles.map(p => item(p.label, () => props.onNew(p.id)))}
              {submenu('Split Terminal with Profile', 'split', noProfiles)}
              <hr />
              {submenu('Select Default Profile', 'default', noProfiles)}
              <hr />
              {submenu('Run Task…', 'tasks', !scripts?.length)}
              {item('Configure Tasks…', props.onConfigureTasks, { disabled: scripts === null })}
            </>
          )}
          {view === 'split' && <>{back('Split with Profile')}{props.profiles.map(p => item(p.label, () => props.onSplit(p.id)))}</>}
          {view === 'default' && <>{back('Default Profile')}{props.profiles.map(p => item(p.label, () => props.onDefault(p.id), { checked: p.id === props.defaultProfile }))}</>}
          {view === 'tasks' && <>{back('Run Task')}{scripts?.map(s => item(`npm run ${s}`, () => props.onRunScript(s)))}</>}
        </div>
      )}
    </div>
  )
}
