import React, { useEffect, useState } from 'react'
import { Palette, Bot, Wrench, PanelsTopLeft, Cloud, X } from 'lucide-react'
import { Modal } from './ChatHistory'
import { GLASS_LEVELS, GlassLevel, ThemePreference, Backdrop } from '../theme'
import { isCloudModel } from '../models'
import DotSpinner from './DotSpinner'
import { SPINNERS, SpinnerId } from '../spinners'
import {
  MAX_AGENT_ITERATIONS, useMaxIterations, useMcpApproval, useStartPermission, useAllowedCommands,
  useTypewriterSetting, useTypingCaretSetting, useThinkingStyle, useMotionPreference, listCloudConsents, revokeCloudConsent, useSettingsVersion,
} from '../settings'

export type SettingsSection = 'appearance' | 'agent' | 'tools' | 'layout'

const SECTIONS: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={14} /> },
  { id: 'agent', label: 'Agent', icon: <Bot size={14} /> },
  { id: 'tools', label: 'Tools', icon: <Wrench size={14} /> },
  { id: 'layout', label: 'Layout', icon: <PanelsTopLeft size={14} /> },
]

interface McpServer { name: string; status: string; type?: string; tools?: unknown[]; error?: string }

export interface SettingsProps {
  section: SettingsSection
  onSection: (section: SettingsSection) => void
  onClose: () => void
  theme: ThemePreference
  onTheme: (value: ThemePreference) => void
  glass: GlassLevel
  onGlass: (value: GlassLevel) => void
  backdrop: Backdrop
  onBackdrop: (value: Backdrop) => void
  hasMaterial: boolean
  panels: { side: boolean; terminal: boolean; chat: boolean }
  onPanel: (panel: 'side' | 'terminal' | 'chat', open: boolean) => void
  onResetLayout: () => void
}

function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: { id: T; label: string; disabled?: boolean; title?: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button
          key={o.id} role="radio" aria-checked={value === o.id} disabled={o.disabled} title={o.title}
          className={`seg-btn${value === o.id ? ' seg-btn--on' : ''}`} onClick={() => onChange(o.id)}
        >{o.label}</button>
      ))}
    </div>
  )
}

function Field({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div className="field-text"><strong>{title}</strong>{hint && <small>{hint}</small>}</div>
      <div className="field-control">{children}</div>
    </div>
  )
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} className={`switch${checked ? ' switch--on' : ''}`} onClick={() => onChange(!checked)}>
      <span />
    </button>
  )
}

export default function SettingsModal(props: SettingsProps) {
  const { section, onSection, onClose } = props
  return (
    <Modal label="Settings" title="Settings" width={720} onClose={onClose}>
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map(s => (
            <button key={s.id} className={`settings-tab${section === s.id ? ' settings-tab--on' : ''}`} aria-current={section === s.id ? 'page' : undefined} onClick={() => onSection(s.id)}>
              {s.icon}{s.label}
            </button>
          ))}
        </nav>
        <div className="settings-body">
          {section === 'appearance' && <Appearance {...props} />}
          {section === 'agent' && <Agent />}
          {section === 'tools' && <Tools />}
          {section === 'layout' && <Layout {...props} />}
        </div>
      </div>
    </Modal>
  )
}

function Appearance(p: SettingsProps) {
  const [typewriter, setTypewriter] = useTypewriterSetting()
  const [thinking, setThinking] = useThinkingStyle()
  const [caret, setCaret] = useTypingCaretSetting()
  const [motion, setMotion] = useMotionPreference()
  return (
    <>
      <Field title="Theme" hint="System follows your operating system.">
        <Segmented label="Theme" value={p.theme} onChange={p.onTheme} options={[
          { id: 'system', label: 'System' }, { id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' },
        ]} />
      </Field>
      <Field title="Glass" hint="How much of the background shows through the panels.">
        <Segmented label="Glass" value={p.glass} onChange={p.onGlass} options={GLASS_LEVELS.map(l => ({ id: l.id, label: l.label }))} />
      </Field>
      <Field title="Background" hint={p.hasMaterial ? 'Desktop glass lets your real desktop show through where the system supports it.' : 'Desktop glass is not available on this system.'}>
        <Segmented label="Background" value={p.backdrop} onChange={p.onBackdrop} options={[
          { id: 'app', label: 'Built-in' }, { id: 'desktop', label: 'Desktop glass', disabled: !p.hasMaterial },
        ]} />
      </Field>
      <Field title="Motion" hint="System follows your operating system's reduced-motion preference.">
        <Segmented label="Motion" value={motion} onChange={setMotion} options={[
          { id: 'system', label: 'System' }, { id: 'on', label: 'Always on' }, { id: 'reduced', label: 'Reduced' },
        ]} />
      </Field>
      <Field title="Thinking animation" hint="The loader shown while the model is working.">
        <span className="thinking-pick">
          <DotSpinner id={thinking} />
          <select className="num" aria-label="Thinking animation" value={thinking} onChange={e => setThinking(e.target.value as SpinnerId)}>
            {SPINNERS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </span>
      </Field>
      <Field title="Type out replies" hint="Chat replies appear letter by letter. Turn off to show them in full as they arrive.">
        <Switch label="Type out replies" checked={typewriter} onChange={setTypewriter} />
      </Field>
      <Field title="Typing cursor" hint="A blinking bar under the reply while it is being typed.">
        <Switch label="Typing cursor" checked={caret} onChange={setCaret} />
      </Field>
    </>
  )
}

function Agent() {
  const [iterations, setIterations] = useMaxIterations()
  const [start, setStart] = useStartPermission()
  const [commands, setCommands] = useAllowedCommands()
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <>
      <Field title="Permission when the app opens" hint="Ask first waits for Keep before any file is written. Autopilot writes right away. You can still switch from the composer at any time.">
        <Segmented label="Permission when the app opens" value={start} onChange={setStart} options={[
          { id: 'ask', label: 'Ask first' }, { id: 'autopilot', label: 'Autopilot' },
        ]} />
      </Field>
      <Field title="Maximum agent steps" hint={`How many times the agent may continue on its own after one message (1 to ${MAX_AGENT_ITERATIONS}).`}>
        <input
          className="num" type="number" min={1} max={MAX_AGENT_ITERATIONS} aria-label="Maximum agent steps"
          value={draft ?? iterations}
          onChange={e => { setDraft(e.target.value); setIterations(Number(e.target.value)) }}
          onBlur={() => setDraft(null)}
        />
      </Field>
      <Field title="Commands always allowed" hint="These run without asking. Remove one to be asked again.">
        <span />
      </Field>
      {commands.length === 0 ? (
        <p className="settings-empty">None yet. Choose “Always allow” on a command card to add one.</p>
      ) : (
        <ul className="settings-list">
          {commands.map(c => (
            <li key={c}>
              <code>{c}</code>
              <button className="icon-btn" aria-label={`Remove ${c}`} title="Remove" onClick={() => setCommands(commands.filter(x => x !== c))}><X size={13} /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Tools() {
  const [approval, setApproval] = useMcpApproval()
  const [models, setModels] = useState<string[] | null>(null)
  const [servers, setServers] = useState<McpServer[] | null>(null)
  const [restarting, setRestarting] = useState<string | null>(null)
  useSettingsVersion()
  const consents = listCloudConsents()

  const loadServers = () => {
    Promise.resolve((window as any).api?.mcpGetServers?.()).then(s => setServers(Array.isArray(s) ? s : [])).catch(() => setServers([]))
  }
  useEffect(() => {
    Promise.resolve((window as any).api?.ollamaTags?.()).then(m => setModels(Array.isArray(m) ? m : [])).catch(() => setModels([]))
    loadServers()
  }, [])

  async function restart(name: string) {
    setRestarting(name)
    try { await (window as any).api?.mcpRestartServer?.(name) } catch {}
    setRestarting(null)
    loadServers()
  }

  return (
    <>
      <Field title="Ask before MCP tools run" hint="Each call to an outside tool waits for your approval.">
        <Switch label="Ask before MCP tools run" checked={approval} onChange={setApproval} />
      </Field>

      <h3 className="settings-heading">MCP servers</h3>
      {servers === null ? <p className="settings-empty">Loading…</p> : servers.length === 0 ? (
        <p className="settings-empty">No MCP servers are configured.</p>
      ) : (
        <ul className="settings-list">
          {servers.map(s => (
            <li key={s.name}>
              <span className={`dot dot--${s.status}`} aria-hidden="true" />
              <span className="settings-grow"><strong>{s.name}</strong> <small>{s.status}{s.tools ? ` · ${s.tools.length} tools` : ''}</small>{s.error && <small className="settings-error">{s.error}</small>}</span>
              <button className="btn" disabled={restarting === s.name} onClick={() => restart(s.name)}>{restarting === s.name ? 'Restarting…' : 'Restart'}</button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="settings-heading">Models</h3>
      {models === null ? <p className="settings-empty">Loading…</p> : models.length === 0 ? (
        <p className="settings-empty">No models found. Start Ollama to list them.</p>
      ) : (
        <ul className="settings-list">
          {models.map(m => (
            <li key={m}>
              <span className="settings-grow">{m}</span>
              {isCloudModel(m) ? <span className="chip"><Cloud size={11} />&nbsp;Cloud</span> : <span className="chip">Local</span>}
            </li>
          ))}
        </ul>
      )}

      <h3 className="settings-heading">Projects allowed to use cloud models</h3>
      {consents.length === 0 ? (
        <p className="settings-empty">None. You are asked before a project sends anything to a cloud model.</p>
      ) : (
        <ul className="settings-list">
          {consents.map(p => (
            <li key={p}>
              <span className="settings-grow" title={p}>{p || 'No project'}</span>
              <button className="btn" onClick={() => revokeCloudConsent(p)}>Revoke</button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Layout(p: SettingsProps) {
  return (
    <>
      <Field title="Side panel" hint="Explorer and Source Control."><Switch label="Side panel" checked={p.panels.side} onChange={v => p.onPanel('side', v)} /></Field>
      <Field title="Terminal"><Switch label="Terminal" checked={p.panels.terminal} onChange={v => p.onPanel('terminal', v)} /></Field>
      <Field title="Chat"><Switch label="Chat" checked={p.panels.chat} onChange={v => p.onPanel('chat', v)} /></Field>
      <Field title="Panel sizes" hint="Drag the dividers to resize. Sizes are remembered for each project.">
        <button className="btn" onClick={p.onResetLayout}>Reset sizes</button>
      </Field>
    </>
  )
}
