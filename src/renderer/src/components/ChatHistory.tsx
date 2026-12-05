import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

export interface HistorySession {
  id: string
  name: string
  lastActive: number
  workspace?: string | null
  isDeleted?: boolean
  isCleared?: boolean
}

interface Props {
  sessions: HistorySession[]
  activeId: string
  project: string | null
  onOpen: (id: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  onRestore: (id: string) => void
  onTimeMachine: () => void
  onClose: () => void
}

/** Modal dialog rendered over the whole window. */
export function Modal({ label, title, width, onClose, children }: {
  label: string
  title: string
  width: number
  onClose: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className="scrim" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={label} style={{ width }} onMouseDown={e => e.stopPropagation()}>
        <div className="panel-bar">
          <strong>{title}</strong>
          <button className="icon-btn push-right" onClick={onClose} aria-label="Close"><X size={14} strokeWidth={2} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}

const projectName = (path?: string | null) => path ? path.split(/[\\/]/).pop() : 'No project'

function dayLabel(time: number) {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  if (time >= startOfToday) return 'Today'
  if (time >= startOfToday - 86_400_000) return 'Yesterday'
  return 'Earlier'
}

export default function ChatHistory({ sessions, activeId, project, onOpen, onRename, onDelete, onRestore, onTimeMachine, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [allProjects, setAllProjects] = useState(!project)
  const [showDeleted, setShowDeleted] = useState(true)
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)

  const visible = sessions
    .filter(s => showDeleted || !s.isDeleted)
    .filter(s => allProjects || s.workspace === project)
    .filter(s => s.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.lastActive - a.lastActive)

  const saveName = () => {
    if (editing?.name.trim()) onRename(editing.id, editing.name.trim())
    setEditing(null)
  }

  let lastDay = ''

  return (
    <Modal label="Chat history" title="History" width={560} onClose={onClose}>
      <div className="history-filters">
        <input autoFocus type="search" aria-label="Search history" placeholder="Search conversations" value={query} onChange={e => setQuery(e.target.value)} />
        <div className="row-gap">
          <button className="btn" aria-pressed={!allProjects} disabled={!project} onClick={() => setAllProjects(false)}>This project</button>
          <button className="btn" aria-pressed={allProjects} onClick={() => setAllProjects(true)}>All projects</button>
          <label className="push-right check"><input type="checkbox" checked={showDeleted} onChange={e => setShowDeleted(e.target.checked)} /> Show deleted</label>
        </div>
      </div>
      <div className="history-entries">
        {visible.length === 0 && <div className="history-empty">No conversations found</div>}
        {visible.map(s => {
          const day = dayLabel(s.lastActive)
          const heading = day !== lastDay ? <div className="history-day">{day}</div> : null
          lastDay = day
          const status = s.isCleared ? 'Cleared · messages kept' : s.isDeleted ? 'Deleted' : s.id === activeId ? 'current' : ''
          return (
            <React.Fragment key={s.id}>
              {heading}
              <div className={`history-entry${s.id === activeId ? ' is-active' : ''}`}>
                {editing?.id === s.id ? (
                  <input
                    autoFocus aria-label="Conversation name" value={editing.name}
                    onChange={e => setEditing({ id: s.id, name: e.target.value })}
                    onBlur={saveName}
                    onKeyDown={e => e.key === 'Enter' && saveName()}
                  />
                ) : (
                  <button className="history-open" onClick={() => !s.isDeleted && onOpen(s.id)} disabled={s.isDeleted}>
                    <span className={s.isDeleted && !s.isCleared ? 'is-struck' : ''}>{s.name}</span>
                    <span className="history-meta">
                      {projectName(s.workspace)} · {new Date(s.lastActive).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      {status && ` · ${status}`}
                    </span>
                  </button>
                )}
                {s.isDeleted ? (
                  <button className="btn" onClick={() => onRestore(s.id)}>Restore</button>
                ) : (
                  <>
                    <button className="btn" onClick={() => setEditing({ id: s.id, name: s.name })}>Rename</button>
                    <button className="btn" onClick={() => onDelete(s.id)}>Delete</button>
                  </>
                )}
              </div>
            </React.Fragment>
          )
        })}
      </div>
      <div className="history-footer">
        <span>Need an older state of all chats?</span>
        <button className="btn push-right" onClick={onTimeMachine}>Time Machine…</button>
      </div>
    </Modal>
  )
}
