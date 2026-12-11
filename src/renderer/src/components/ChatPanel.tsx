import React, { useState, useRef, useEffect } from 'react'
import { Plus, History, Zap, Copy, FilePlus, FileDiff, CheckCircle2, RotateCcw, X, Bot, ClipboardList, Bug, Layers, MessageCircleQuestion, Database, MoreHorizontal, ArrowUp, Square, Cloud, ChevronDown, Check, Undo2, Paperclip } from 'lucide-react'
import ChatHistory, { Modal } from './ChatHistory'
import { isCloudModel, modelLocation } from '../models'
import { useTypewriter } from '../typewriter'
import {
  MAX_AGENT_ITERATIONS, useMaxIterations, useMcpApproval, useAllowedCommands, allowCommand,
  readStartsOnAutopilot, useTypewriterSetting, useTypingCaretSetting, useThinkingStyle
} from '../settings'
import type { SettingsSection } from './SettingsModal'
import DotField from './DotField'
import DotSpinner from './DotSpinner'
import { findActionBlocks } from '../actionBlocks'
import { activityMessages, prettyToolName, ActivityKind } from '../activity'
import { filterMcpToolsForIntent } from './mcpToolFiltering'
import { buildMcpToolGuidance } from './mcpToolGuidance'
import { parsePlainTextToolCalls } from './ollamaToolCallParsing'
import { NATIVE_TOOLS, NATIVE_TOOL_NAMES, nativeCallToBlock, escapesProject } from '../nativeActions'
import { createThinkFilter } from '../thinkFilter'
import { findOrphanCodeBlocks, OrphanBlock } from '../orphanBlocks'
import { agentCandidates } from '../toolModels'

interface ExecuteAction {
  command: string
  status: 'pending' | 'running' | 'completed' | 'error'
  iteration?: number
  output?: string
  error?: string
}

interface Message {
  role: 'user' | 'assistant' | 'tool'
  content: string
  writes?: WriteAction[]
  executes?: ExecuteAction[]
  /** Agent mode, but the reply held code and no file actions */
  missedActions?: boolean
  /** Code blocks of that reply that can be saved as files without asking the model again */
  orphans?: OrphanBlock[]
  /** Why file actions in the reply were not carried out */
  blockedReason?: string
  elapsed?: number
  promptTokens?: number
  responseTokens?: number
  model?: string
  images?: string[]
  isToolOutput?: boolean
  tool_calls?: any[]
  tool_call_id?: string
  name?: string
  toolStatus?: 'pending' | 'running' | 'completed' | 'error'
}

interface WriteAction {
  path: string
  content: string
  accepted: boolean | null
  prevContent?: string
  error?: string
  /** false while the change is only proposed and not yet on disk */
  applied?: boolean
  /** true when the file did not exist before this change */
  isNew?: boolean
}

interface PendingMcpCall {
  toolCall: any
  serverName: string
  toolName: string
  args: any
  status: 'pending' | 'running' | 'completed'
  result?: string
}

interface PendingMcpBatch {
  sessionId: string
  calls: PendingMcpCall[]
  nextMessages: Message[]
  iteration: number
}

interface Session {
  id: string
  name: string
  messages: Message[]
  mode: 'agent' | 'plan' | 'debug' | 'multitask' | 'ask'
  createdAt: number
  lastActive: number
  isDeleted?: boolean
  isCleared?: boolean
  workspace?: string | null
  tabs?: string[]
  openFile?: string | null
}

const AGENT_MODES = ['agent', 'plan', 'debug', 'multitask', 'ask'] as const
type AgentMode = typeof AGENT_MODES[number]
declare global {
  interface Window {
    api: {
      writeFile: (p: string, content: string) => Promise<boolean>
      readFile: (p: string) => Promise<string>
      listFiles: (p: string) => Promise<string[]>
      deleteFile: (p: string) => Promise<boolean>
      fileExists?: (p: string) => Promise<boolean>
      getGitStatus: (p: string) => Promise<{ branch: string; ahead: number; behind: number; changes: { status: string; path: string }[] }>
      platform?: { os: string; material: boolean }
      setTheme?: (preference: string, theme: string) => Promise<void>
      loadSessions: () => Promise<Session[] | null>
      saveSessions: (data: string) => Promise<void>
      listBackups: () => Promise<string[]>
      restoreBackup: (name: string) => Promise<Session[] | null>
      getHistoricalSessions: () => Promise<Session[]>
      ollamaTags: () => Promise<string[]>
      ollamaChat: (payload: object, requestId?: string) => Promise<string>
      ollamaCancel?: (requestId: string) => Promise<void>
      onOllamaChunk?: (requestId: string, cb: (text: string) => void) => () => void
      execCommand: (cwd: string, command: string) => Promise<{ success: boolean; stdout?: string; stderr?: string; error?: string }>
      mcpGetConfig: () => Promise<any>
      mcpSaveConfig: (config: any) => Promise<boolean>
      mcpGetServers: () => Promise<any[]>
      mcpRestartServer: (name: string) => Promise<void>
      mcpCallTool: (serverName: string, toolName: string, args: any) => Promise<any>
      memory: {
        store: (item: any) => Promise<any>
        query: (q: string, scope?: string, limit?: number) => Promise<any[]>
        all: () => Promise<any[]>
      }
      modelRouterSelect?: (prompt: string, installedModels?: string[], fallbackModel?: string) => Promise<{
        taskCategory: string
        confidence: number
        selectedModel: string
        suitabilityScore: number
        isOptimal: boolean
      recommendedModelToPull?: string
      reason: string
      usedLlmRouter?: boolean
      routerModel?: string
      recommendedRouterModel?: string
      }>
      ollamaPullModel?: (modelName: string) => Promise<{ success: boolean; message?: string }>
      ollamaCapabilities?: (names: string[]) => Promise<Record<string, { tools: boolean; thinking: boolean; size?: string }>>
    }
  }
}

interface Props {
  model: string
  models: string[]
  onModelChange: (m: string) => void
  onModelsChange?: (models: string[]) => void
  rootPath: string | null
  openFile: string | null
  fileContent: string
  onWriteFile: (content: string) => void
  onRefreshTree: () => void
  onOpenFile?: (path: string) => void
  onOpenDiff?: (filename: string, original: string, current: string) => void
  onSessionsChange?: (sessions: Session[]) => void
  activeId?: string
  onActiveIdChange?: (id: string) => void
  openFiles?: string[]
  activeFile?: string | null
  onOpenSettings?: (section: SettingsSection) => void
}

function newSession(count: number, mode: AgentMode = 'agent', workspace: string | null = null): Session {
  const now = Date.now()
  const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15)
  return { 
    id,
    name: `Session ${count}`, 
    messages: [], 
    mode,
    createdAt: now,
    lastActive: now,
    workspace
  }
}

function Markdown({ text }: { text: string }) {
  const parts: React.ReactNode[] = []
  const lines = text.split('\n')
  
  let currentBlock: string[] = []
  let mode: 'p' | 'code' | 'list' | 'tree' = 'p'
  let codeLang = ''

  const flush = (key: number) => {
    if (currentBlock.length === 0 && mode !== 'code') return
    const content = currentBlock.join('\n')
    
    if (mode === 'code') {
      parts.push(
        <div key={key} className="md-code-block">
          <div className="md-code-header">
            <span className="md-code-lang">{codeLang || 'text'}</span>
            <button className="md-code-copy" onClick={() => navigator.clipboard.writeText(content)}>
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V2zm2-1a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V2a1 1 0 0 0-1-1H6zM2 5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1h1v1a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1v1H2z"/></svg>
            </button>
          </div>
          <pre className="md-code-content"><code>{content}</code></pre>
        </div>
      )
    } else if (mode === 'tree') {
      parts.push(
        <div key={key} className="md-tree-block">
          {currentBlock.map((line, idx) => (
            <div key={idx} className="md-tree-line">
              {line.split('').map((char, ci) => {
                const isTreeChar = ['├', '─', '└', '│', ' ', '.'].includes(char)
                return <span key={ci} className={isTreeChar ? 'md-tree-glyph' : 'md-tree-text'}>{char}</span>
              })}
            </div>
          ))}
        </div>
      )
    } else if (mode === 'list') {
      parts.push(<ul key={key} className="md-list">{currentBlock.map((li, idx) => <li key={`${key}-li-${idx}`}>{parseInline(li, `${key}-li-${idx}`)}</li>)}</ul>)
    } else {
      // Group consecutive text lines into paragraphs; blank lines and headings split groups
      const paraLines: string[] = []
      const flushPara = (k: string) => {
        if (paraLines.length === 0) return
        const nodes: React.ReactNode[] = []
          paraLines.forEach((l, li) => {
            if (li > 0) nodes.push(<br key={`br-${li}`} />)
            nodes.push(...(parseInline(l, `${k}-line-${li}`) as React.ReactNode[]))
        })
        parts.push(<p key={k} className="md-p">{nodes}</p>)
        paraLines.length = 0
      }

      currentBlock.forEach((line, idx) => {
        if (line.startsWith('### ')) {
          flushPara(`${key}-para-${idx}`)
          parts.push(<h3 key={`${key}-${idx}`} className="md-h3">{parseInline(line.slice(4))}</h3>)
        } else if (line.startsWith('## ')) {
          flushPara(`${key}-para-${idx}`)
          parts.push(<h2 key={`${key}-${idx}`} className="md-h2">{parseInline(line.slice(3))}</h2>)
        } else if (line.startsWith('# ')) {
          flushPara(`${key}-para-${idx}`)
          parts.push(<h1 key={`${key}-${idx}`} className="md-h1">{parseInline(line.slice(2))}</h1>)
        } else if (line.trim() === '') {
          flushPara(`${key}-para-${idx}`)
          parts.push(<div key={`${key}-${idx}`} className="md-spacer" />)
        } else {
          paraLines.push(line)
        }
      })
      flushPara(`${key}-para-end`)
    }
    currentBlock = []
  }

  lines.forEach((line, i) => {
    const trimmed = line.trim()
    
    // Code block toggle
    if (trimmed.startsWith('```')) {
      if (mode === 'code') {
        flush(i)
        mode = 'p'
      } else {
        flush(i)
        mode = 'code'
        codeLang = trimmed.slice(3).toLowerCase()
      }
      return
    }

    if (mode === 'code') {
      currentBlock.push(line)
      return
    }

    // Tree detection
    const isTreeLine = trimmed.match(/^[├└│].*[├──└──│]/) || (mode === 'tree' && (trimmed.startsWith('.') || line.includes('├──') || line.includes('└──')))
    if (isTreeLine) {
      if (mode !== 'tree') { flush(i); mode = 'tree' }
      currentBlock.push(line)
      return
    } else if (mode === 'tree') {
      flush(i); mode = 'p'
    }

    // List detection
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      if (mode !== 'list') { flush(i); mode = 'list' }
      currentBlock.push(trimmed.slice(2))
      return
    } else if (mode === 'list') {
      flush(i); mode = 'p'
    }

    currentBlock.push(line)
  })

  flush(9999)

  function parseInline(t: string, keyPrefix?: string) {
    const tokens: React.ReactNode[] = []
    let i = 0
    let tokenIndex = 0
    while (i < t.length) {
      // Bold **
      if (t.startsWith('**', i)) {
        const end = t.indexOf('**', i + 2)
        if (end !== -1) {
          tokens.push(<b key={`${keyPrefix ?? 'tok'}-bold-${tokenIndex++}`}>{t.slice(i + 2, end)}</b>)
          i = end + 2
          continue
        } else {
          tokens.push('**')
          i += 2
          continue
        }
      }
      // Inline Code `
      if (t[i] === '`') {
        const end = t.indexOf('`', i + 1)
        if (end !== -1) {
          tokens.push(<code key={`${keyPrefix ?? 'tok'}-code-${tokenIndex++}`} className="md-inline-code">{t.slice(i + 1, end)}</code>)
          i = end + 1
          continue
        } else {
          tokens.push('`')
          i += 1
          continue
        }
      }
      
      // Text
      let nextSpecial = -1
      const nextBold = t.indexOf('**', i)
      const nextCode = t.indexOf('`', i)
      if (nextBold !== -1 && (nextCode === -1 || nextBold < nextCode)) nextSpecial = nextBold
      else if (nextCode !== -1) nextSpecial = nextCode
      
      if (nextSpecial === -1) {
        tokens.push(t.slice(i))
        break
      } else {
        tokens.push(t.slice(i, nextSpecial))
        i = nextSpecial
      }
    }
    return tokens
  }

  return <div className="markdown-body">{parts}</div>
}

/** An assistant reply that types itself out while it is being written. */
function TypedMessageContent({ live, content, onTyping, caret, ...rest }: { live: boolean; onTyping?: (typing: boolean) => void; caret?: boolean } & React.ComponentProps<typeof MessageContent>) {
  const [enabled] = useTypewriterSetting()
  const typed = useTypewriter(content, live && enabled)
  const typing = live && enabled && typed.length < content.length
  // The chat panel hides its "working" line while text is being typed
  useEffect(() => {
    if (!live) return
    onTyping?.(typing)
    return () => onTyping?.(false)
  }, [live, typing])
  return (
    <>
      <MessageContent content={typed} final={!typing} {...rest} />
      {typing && caret && <div className="type-caret-row" aria-hidden="true"><span className="type-caret" /></div>}
    </>
  )
}

function MessageContent({ content, final = true, writes, executes, onAccept, onRevert, onOpenDiff, onExecuteAllow, onExecuteAlwaysAllow, onExecuteCancel }: {
  content: string
  /** False while text is still being typed: a block is only shown once its closing fence is in */
  final?: boolean
  writes?: WriteAction[]
  executes?: ExecuteAction[]
  onAccept: (path: string) => void
  onRevert: (path: string) => void
  onOpenDiff?: (filename: string, original: string, current: string) => void
  onExecuteAllow?: (command: string, always: boolean) => void
  onExecuteCancel?: (command: string) => void
}) {
  const parts: React.ReactNode[] = []
  let last = 0

  for (const block of findActionBlocks(content, { final })) {
    const match = { index: block.start, end: block.end, 1: block.type, 2: block.rawPath, 3: block.content }
    if (match.index > last) {
      parts.push(<Markdown key={`text-${last}`} text={content.slice(last, match.index)} />)
    }
    const type = match[1]
    const filePath = match[2] ? decodeURIComponent(match[2].trim()) : ''
    const blockContent = match[3]
    const write = writes?.find(w => w.path.endsWith(filePath) || w.path === filePath)
    const fileName = filePath.split('/').pop()

    function handleFileClick() {
      if (type === 'replace' && write) {
        // Open diff: original vs proposed
        onOpenDiff?.(filePath, write.prevContent ?? '', write.content)
      } else if (type === 'write' && write) {
        // Open proposed new file as diff with empty original
        onOpenDiff?.(filePath, '', write.content)
      }
    }

    if (type === 'execute') {
      const command = blockContent.trim()
      const exec = executes?.find(e => e.command === command)
      
      // If no matching exec (blocked in ask/plan modes), show as a suggestion
      if (!exec) {
        parts.push(
          <div key={match.index} style={{ margin: '8px 0', padding: '10px 12px', background: 'rgba(var(--tint),0.04)', borderRadius: '6px', border: '1px solid rgba(var(--tint),0.08)', fontSize: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px', color: 'var(--muted)' }}>
              <Zap size={12} strokeWidth={2} />
              <span>Suggested command:</span>
            </div>
            <code style={{ background: 'rgba(0,0,0,0.3)', padding: '2px 6px', borderRadius: '3px', fontSize: '11px' }}>{command}</code>
            <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--muted)' }}>
              Switch to <strong style={{ color: 'var(--link)' }}>Agent</strong> mode to execute this command.
            </div>
          </div>
        )
        last = match.end
        continue
      }

      if (exec.status !== 'pending') {
        parts.push(
          <div key={match.index} style={{ margin: '8px 0', fontSize: '11px', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            {exec.status === 'completed' ? <CheckCircle2 size={12} color="#10b981" /> : 
             exec.status === 'error' ? <RotateCcw size={12} color="#ef4444" /> : 
             <div className="toolbar-spinner" style={{width: 10, height: 10, borderBottomColor: 'transparent'}} />}
            <span>{exec.status === 'completed' ? 'Executed:' : exec.status === 'error' ? 'Failed:' : 'Running:'} <code style={{background: 'transparent', padding: 0}}>{command}</code></span>
          </div>
        )
        last = match.end
        continue
      }

      parts.push(
        <div key={match.index} className="step-line">
          <Zap size={12} strokeWidth={2} />
          <span>Waiting for approval: <code>{command}</code></span>
        </div>
      )
      last = match.end
      continue
    }

    parts.push(
      <div key={match.index} className="write-block">
        <div className="write-block-header">
          <div className="write-block-info">
            <span className="write-block-icon">{type === 'replace' ? <FileDiff size={13} strokeWidth={2} /> : <FilePlus size={13} strokeWidth={2} />}</span>
            <button
              className="write-block-file write-block-file--clickable"
              onClick={handleFileClick}
              title={type === 'replace' ? 'View diff' : 'Preview file'}
            >
              {fileName}
            </button>
            <span className="write-block-type">{type === 'replace' ? 'patch' : 'write'}</span>
          </div>
          <div className="write-block-actions">
            {write && write.accepted !== null ? (
              <div className={`write-status-pill ${write.accepted ? 'pill--accepted' : 'pill--reverted'}`}>
                {write.accepted ? <><CheckCircle2 size={10} strokeWidth={2.5} /> Kept</> : <><RotateCcw size={10} strokeWidth={2.5} /> Undone</>}
              </div>
            ) : write ? <span className="write-block-type">to review</span> : null}
          </div>
        </div>
      </div>
    )
    last = match.end
  }
  if (last < content.length) {
    parts.push(<Markdown key={`text-${last}`} text={content.slice(last)} />)
  }

  return <div className="msg-content-inner">{parts}</div>
}

function ModeIcon({ mode }: { mode: AgentMode }) {
  if (mode === 'agent')     return <Bot size={13} strokeWidth={1.8} />
  if (mode === 'plan')      return <ClipboardList size={13} strokeWidth={1.8} />
  if (mode === 'debug')     return <Bug size={13} strokeWidth={1.8} />
  if (mode === 'multitask') return <Layers size={13} strokeWidth={1.8} />
  if (mode === 'ask')       return <MessageCircleQuestion size={13} strokeWidth={1.8} />
  return null
}

export default function ChatPanel({
  model, models, onModelChange, onModelsChange,
  rootPath, openFile, fileContent,
  onWriteFile, onRefreshTree, onOpenFile,
  onOpenDiff,
  onSessionsChange,
  activeId: activeIdProp, onActiveIdChange, openFiles, activeFile, onOpenSettings
}: Props) {
  const _dbg = (m: string) => console.debug && console.debug(`ChatPanel.effect: ${m}`)
  const [sessions, setSessions] = useState<Session[]>(() => [newSession(1, 'agent', rootPath)])
  const [activeId, setActiveId] = useState<string>(sessions[0].id)

  const skipNextActiveSyncRef = useRef(false)

  // Bi-directional sync for activeId
  useEffect(() => {
    _dbg('sync -> onActiveIdChange')
    if (skipNextActiveSyncRef.current) {
      skipNextActiveSyncRef.current = false
      return
    }
    if (activeId && onActiveIdChange) {
      onActiveIdChange(activeId);
    }
  }, [activeId, onActiveIdChange]);

  useEffect(() => {
    _dbg('prop activeIdProp -> setActiveId')
    if (activeIdProp && activeIdProp !== activeId) {
      // Mark that the next local activeId change was caused by prop sync
      skipNextActiveSyncRef.current = true
      setActiveId(activeIdProp);
    }
  }, [activeIdProp, activeId]);

  // Save open tabs and active file dynamically into the active session.
  // Only sync into sessions that already have messages — a brand-new session
  // should start clean and not inherit the previous session's editor state.
  useEffect(() => {
    _dbg('sync openFiles/activeFile -> session tabs')
    if (activeId && (openFiles || activeFile)) {
      setSessions(prev => {
        const current = prev.find(s => s.id === activeId);
        if (!current) return prev;

        // Don't overwrite a fresh session with the previous session's editor state
        if (current.messages.length === 0 && current.tabs === undefined && current.openFile === undefined) {
          return prev;
        }

        const isTabsEqual = JSON.stringify(current.tabs || []) === JSON.stringify(openFiles || []);
        const isFileEqual = current.openFile === activeFile;
        
        if (isTabsEqual && isFileEqual) return prev;
        
        return prev.map(s => s.id === activeId ? { ...s, tabs: openFiles, openFile: activeFile } : s);
      });
    }
  }, [openFiles, activeFile, activeId]);

  // Keep active session's workspace in sync with rootPath changes
  useEffect(() => {
    _dbg('sync rootPath -> session.workspace')
    if (activeId && rootPath) {
      setSessions(prev => {
        const current = prev.find(s => s.id === activeId);
        if (current && current.workspace !== rootPath) {
          return prev.map(s => s.id === activeId ? { ...s, workspace: rootPath } : s);
        }
        return prev;
      });
    }
  }, [rootPath, activeId]);
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [typing, setTyping] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const [phraseIndex, setPhraseIndex] = useState(0)
  const [typingCaret] = useTypingCaretSetting()
  const [showHistory, setShowHistory] = useState(false)
  const [autopilot, setAutopilot] = useState(readStartsOnAutopilot)
  const autopilotRef = useRef(readStartsOnAutopilot())
  const bottomRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // Keep a ref to the latest model value so async send() always uses the current selection
  const modelRef = useRef(model)
  useEffect(() => { modelRef.current = model }, [model])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [showForensics, setShowForensics] = useState(false)
  const [menu, setMenu] = useState<'mode' | 'model' | 'permission' | 'more' | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)
  const [consentFor, setConsentFor] = useState<string | null>(null)
  const [thinkingStyle] = useThinkingStyle()
  const [maxAgentIterations] = useMaxIterations()
  const [requireMcpApproval] = useMcpApproval()
  const [pendingMcpBatch, setPendingMcpBatch] = useState<PendingMcpBatch | null>(null)
  const pendingMcpBatchRef = useRef<PendingMcpBatch | null>(null)
  const [backups, setBackups] = useState<any[]>([])
  const [confirmBackup, setConfirmBackup] = useState<string | null>(null)
  const [attachments, setAttachments] = useState<{ name: string; base64: string; type: string }[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const hasLoadedRef = useRef(false)
  const startTimeRef = useRef<number>(0)
  // Stop bumps the run number; work started under an older number gives up
  const runRef = useRef(0)
  const requestRef = useRef<{ id: string; controller: AbortController } | null>(null)
  const [runningCommands, setRunningCommands] = useState(0)
  const busy = loading || runningCommands > 0
  const [allowedCommandList] = useAllowedCommands()
  const alwaysAllowedCommands = React.useMemo(() => new Set(allowedCommandList), [allowedCommandList])

  const [routerRec, setRouterRec] = useState<{
    taskCategory: string
    selectedModel: string
    suitabilityScore: number
    isOptimal: boolean
    recommendedModelToPull?: string
    reason: string
    usedLlmRouter?: boolean
    routerModel?: string
    recommendedRouterModel?: string
  } | null>(null)
  const [pullingModel, setPullingModel] = useState<string | null>(null)
  const [pullStatus, setPullStatus] = useState<string | null>(null)

  const handlePullModel = async (modelName: string) => {
    setPullingModel(modelName)
    setPullStatus(`Pulling free open model '${modelName}' from Ollama library...`)
    try {
      if (window.api?.ollamaPullModel) {
        await window.api.ollamaPullModel(modelName)
        setPullStatus(`Successfully pulled '${modelName}'!`)
        if (window.api?.ollamaTags) {
          const updated = await window.api.ollamaTags()
          if (updated && updated.length > 0) {
            onModelsChange?.(updated)
            onModelChange(modelName)
          }
        }
      }
    } catch (err: any) {
      setPullStatus(`Pull failed: ${err.message}`)
    } finally {
      setTimeout(() => {
        setPullingModel(null)
        setPullStatus(null)
      }, 5000)
    }
  }

  useEffect(() => {
    const loadStoredSessions = async () => {
      try {
        const stored = await window.api.loadSessions()
        if (Array.isArray(stored) && stored.length > 0) {
          // Sanitize loaded sessions — strip any messages with corrupt tool_call arguments
          // (malformed JSON in arguments causes Ollama 400 errors on every subsequent send)
          const sanitizeSessions = (sessions: Session[]): Session[] => {
            return sessions.map(s => ({
              ...s,
              messages: (s.messages || []).filter((msg: any) => {
                if (!msg.tool_calls) return true
                return msg.tool_calls.every((tc: any) => {
                  try {
                    if (tc.function?.arguments && typeof tc.function.arguments === 'string') {
                      JSON.parse(tc.function.arguments)
                    }
                    return true
                  } catch {
                    return false // drop messages with corrupt tool_call arguments
                  }
                })
              })
            }))
          }
          setSessions(sanitizeSessions(stored))
          setActiveId(stored[0].id)
        }
      } catch (e) {
        console.warn('Failed to load stored sessions:', e)
      }
      // Set the guard AFTER the async load completes so the save effect
      // never fires before sessions are restored from disk
      hasLoadedRef.current = true
    }
    loadStoredSessions()
  }, [])

  useEffect(() => {
    _dbg('sessions changed -> persistence (compare ignoring lastActive)')
    if (!hasLoadedRef.current) return

    // Helper to remove ephemeral metadata that shouldn't trigger parent syncs
    const stripMeta = (s: Session) => {
      const { lastActive, ...rest } = s as any
      return rest
    }

    try {
      const forCompare = sessions.map(stripMeta)
      const jsonNoMeta = JSON.stringify(forCompare)

      if ((ChatPanel as any)._lastSentSessionsNoMeta !== jsonNoMeta) {
        // Persist full sessions (including lastActive) to disk
        try {
          window.api.saveSessions(JSON.stringify(sessions))
        } catch (e) {
          console.warn('Failed to save sessions:', e)
        }

        // Only notify parent when non-meta parts actually changed
        if (onSessionsChange) {
          try {
            onSessionsChange(sessions)
          } catch (e) {
            console.warn('onSessionsChange threw:', e)
          }
        }

        ;(ChatPanel as any)._lastSentSessionsNoMeta = jsonNoMeta
      } else {
        _dbg('sessions change only in meta; skipping parent update')
      }
    } catch (e) {
      // Fallback: if anything goes wrong, behave conservatively and still save
      try { window.api.saveSessions(JSON.stringify(sessions)) } catch {}
      if (onSessionsChange) onSessionsChange(sessions)
    }
  }, [sessions])

  useEffect(() => {
    if (rootPath && sessions.length > 0) {
      const hasEmptyWorkspace = sessions.some(s => !s.workspace);
      if (hasEmptyWorkspace) {
        setSessions(prev => prev.map(s => s.workspace ? s : { ...s, workspace: rootPath }));
      }
    }
  }, [rootPath, sessions.length]);

  const activeSession = sessions.find(s => s.id === activeId) ?? sessions[0]
  const messages = Array.isArray(activeSession?.messages) ? activeSession.messages : []
  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : undefined
  const isWaitingFirstToken = lastMsg && lastMsg.role === 'assistant' && !lastMsg.content

  // What to say while the model or agent is busy and no text is being typed
  const runningExec = lastMsg?.executes?.find(e => e.status === 'running')
  const lastToolName = lastMsg?.tool_calls?.[lastMsg.tool_calls.length - 1]?.function?.name
  let activityKind: ActivityKind = 'between'
  let activityDetail = ''
  if (isWaitingFirstToken) activityKind = 'waiting'
  else if (runningExec || runningCommands > 0) { activityKind = 'command'; activityDetail = runningExec?.command ?? '' }
  else if (lastToolName) { activityKind = 'tool'; activityDetail = prettyToolName(lastToolName) }
  else if (lastMsg?.writes?.length) activityKind = 'writes'
  const phrases = React.useMemo(() => activityMessages(activityKind, activityDetail), [activityKind, activityDetail])
  const lastLength = lastMsg?.content?.length ?? 0
  // Once text stops arriving for a moment, the "working" line comes back
  useEffect(() => {
    if (!busy || typing) { setQuiet(false); return }
    const id = setTimeout(() => setQuiet(true), 700)
    return () => clearTimeout(id)
  }, [busy, typing, lastLength])
  const showActivity = busy && !typing && (!!isWaitingFirstToken || quiet)
  useEffect(() => {
    setPhraseIndex(0)
    if (!showActivity) return
    const id = setInterval(() => setPhraseIndex(i => i + 1), 2800)
    return () => clearInterval(id)
  }, [phrases, showActivity])
  const activityText = phrases[phraseIndex % phrases.length]

  useEffect(() => {
    _dbg('activeId -> update lastActive')
    const now = Date.now()
    setSessions(prev => prev.map(s => {
      if (s.id !== activeId) return s
      const last = s.lastActive || 0
      // avoid updating lastActive too frequently
      if (now - last < 2000) return s
      return { ...s, lastActive: now }
    }))
  }, [activeId])

  // The list follows new text only while the reader is at the bottom. Scrolling up to read
  // earlier messages stops it, and it resumes when they scroll back down.
  // (scrollIntoView is avoided: it would also move every ancestor, including the window.)
  const followRef = useRef(true)
  useEffect(() => {
    const list = bottomRef.current?.parentElement
    if (!list) return
    const toBottom = () => { if (followRef.current) list.scrollTop = list.scrollHeight }
    const onScroll = () => { followRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48 }
    list.addEventListener('scroll', onScroll, { passive: true })
    const observer = new MutationObserver(toBottom)
    observer.observe(list, { childList: true, subtree: true, characterData: true })
    return () => { list.removeEventListener('scroll', onScroll); observer.disconnect() }
  }, [])
  useEffect(() => {
    // Opening a session, or sending a message, always shows the latest
    followRef.current = true
    const list = bottomRef.current?.parentElement
    if (list) list.scrollTop = list.scrollHeight
  }, [activeId])

  function setMessages(updater: (prev: Message[]) => Message[]) {
    setSessions(prev => prev.map(s => {
      if (s.id !== activeId) return s
      const prevMsgs = Array.isArray(s.messages) ? s.messages : []
      return { ...s, messages: updater(prevMsgs), lastActive: Date.now() }
    }))
  }

  function setMode(mode: AgentMode) {
    setSessions(prev => prev.map(s => s.id === activeId ? { ...s, mode, lastActive: Date.now() } : s))
    setMenu(null)
  }

  function addSession() {
    const nextNum = sessions.length + 1
    setPermission(false)
    const s = newSession(nextNum, 'agent', rootPath); 
    setSessions(prev => [...prev, s]); 
    setActiveId(s.id); 
    setInput('')
  }

  function restoreSession(id: string) {
    setSessions(prev => prev.map(s => s.id === id ? { ...s, isDeleted: false, isCleared: false, lastActive: Date.now() } : s))
    setActiveId(id)
  }

  async function openForensics() {
    const list = await window.api.listBackups()
    setBackups(list)
    setShowForensics(true)
  }

  async function applyBackup(name: string) {
    const restored = await window.api.restoreBackup(name)
    if (restored) {
      setSessions(restored)
      setActiveId(restored[0].id)
      setConfirmBackup(null)
      setShowForensics(false)
      setShowHistory(false)
    }
  }

  function closeSession(id: string) {
    setSessions(prev => {
      const next = prev.map(s => s.id === id ? { ...s, isDeleted: true } : s)
      const visible = next.filter(s => !s.isDeleted)
      if (visible.length === 0) { 
        setPermission(false)
        const s = newSession(prev.length + 1)
        setActiveId(s.id)
        return [...next, s] 
      }
      if (id === activeId) {
        setActiveId(visible[visible.length - 1].id)
      }
      return next
    })
  }

  function clearSession() {
    setSessions(prev => {
      const current = prev.find(s => s.id === activeId)
      if (!current || current.messages.length === 0) return prev
      // Keep a restorable copy of what is being cleared
      const copy: Session = {
        ...newSession(prev.length + 1, current.mode, current.workspace ?? null),
        name: `${current.name} (before Clear Chat)`,
        messages: current.messages,
        isDeleted: true,
        isCleared: true
      }
      return [...prev.map(s => s.id === activeId ? { ...s, messages: [], lastActive: Date.now() } : s), copy]
    })
  }

  function startRename(id: string, name: string) {
    setEditingId(id); setEditingName(name)
  }

  function saveRename() {
    if (!editingId) return
    setSessions(prev => prev.map(s => s.id === editingId ? { ...s, name: editingName.trim() || s.name } : s))
    setEditingId(null)
  }

  async function buildSystemPrompt(activeMcpTools: any[], mode?: AgentMode): Promise<string> {
    const sessionMode = mode ?? activeSession.mode
    let sys = `You are an expert agentic coding assistant.`

    if (sessionMode === 'ask') {
      sys += `\n\n[MODE: ASK]\nYou are in Q&A mode. Your goal is to explain concepts, answer questions, and help the user understand their code.

⛔ STRICTLY FORBIDDEN in ASK mode:
- Do NOT output any file modifications (no write: or replace: blocks)
- Do NOT execute any commands (no execute blocks)
- Do NOT perform any actions on the project

If you detect that the user's request involves making changes, running commands, or performing tasks:
1. Explain what would need to be done conceptually
2. Explicitly suggest: "Switch to **Agent** mode to implement these changes" or "Switch to **Plan** mode to create a detailed plan first"

If you provide code examples, use standard markdown code blocks (e.g., \`\`\`js) without any 'write:', 'replace:', or 'execute' prefixes.`
    } else if (sessionMode === 'plan') {
      // Plan mode: forbid all code implementation, only allow writing the plan document
      const planFile = `plans/PLAN-${new Date().toISOString().slice(0,10)}.md`
      sys += ` You are in PLANNING mode. Your ONLY output must be a structured requirements and implementation plan written to a markdown file.

⛔ STRICTLY FORBIDDEN:
- Do NOT write, modify, or replace ANY source code files (.ts, .tsx, .js, .py, .css, etc.)
- Do NOT use replace: blocks under any circumstance
- Do NOT execute any commands (no execute blocks)
- Do NOT suggest the user manually make changes
- Do NOT implement anything

✅ YOUR ONLY ALLOWED OUTPUT:
Write the complete plan to a single markdown file using this exact format:
\`\`\`write:${planFile}
# Plan: [Feature/Task Name]

## Overview
[2-3 sentence summary of what will be built and why]

## Requirements
### Functional Requirements
- FR-1: ...
- FR-2: ...

### Non-Functional Requirements
- NFR-1: ...

## Technical Approach
[Architecture decisions, technology choices, patterns to use]

## Implementation Steps
1. **Step name** — description, files affected: \`path/to/file.ts\`
2. **Step name** — description, files affected: \`path/to/file.ts\`
...

## Edge Cases & Risks
- Risk 1: description + mitigation

## Open Questions
- [ ] Question that needs clarification before implementation
\`\`\`

After writing the plan file, briefly summarize what you've planned in 1-2 sentences. The user can then review PLAN.md and switch to Agent mode to implement it.`
    } else {
      sys += ` You have DIRECT WRITE ACCESS to the user's project files. You are NOT a chatbot — you are an autonomous coding agent that writes files.`
      if (sessionMode === 'agent') {
        sys += `\n\n[MODE: AGENT]\nIn AGENT mode, when asked to implement changes, you MUST produce file edits using only action blocks like write:, replace:, or execute:. Do NOT answer with plain text suggestions alone. If the write_file, replace_in_file and run_command tools are available, they do the same as those blocks: use either, never describe the change instead.`
      } else if (sessionMode === 'debug') {
        sys += `\n\n[MODE: DEBUG]\nIn DEBUG mode, analyze logs, diagnose the issue, and provide clear hypotheses. Do NOT make direct file edits unless explicitly instructed.`
      } else if (sessionMode === 'multitask') {
        sys += `\n\n[MODE: MULTITASK]\nIn MULTITASK mode, coordinate changes across multiple files while still using exact action block syntax for edits.`
      }
      sys += `\n\n⚠️ When making code changes in AGENT mode, always output actionable file operations using exact action blocks:
- write:path/to/file for new files
- replace:path/to/file for edits
- execute for shell commands

⚠️ CRITICAL OUTPUT RULES — YOU MUST FOLLOW THESE EXACTLY:

1. NEVER use standard markdown code blocks like \`\`\`python or \`\`\`js to show code. Those do NOTHING.
2. To CREATE a new file, you MUST use this EXACT format (the file will be written to disk automatically):

\`\`\`write:path/to/file.py
# full file content here
\`\`\`

3. To EDIT an existing file, you MUST use this EXACT format:

\`\`\`replace:path/to/file.py
<<<<
exact lines to remove
====
new lines to insert
>>>>
\`\`\`

EXAMPLE — if asked to create app.py:
\`\`\`write:app.py
from flask import Flask
app = Flask(__name__)

@app.route('/')
def hello():
    return 'Hello World'
\`\`\`

EXAMPLE — if asked to add a route to existing app.py:
\`\`\`replace:app.py
<<<<
@app.route('/')
def hello():
    return 'Hello World'
====
@app.route('/')
def hello():
    return 'Hello World'

@app.route('/health')
def health():
    return 'OK'
>>>>
\`\`\`

4. To EXECUTE a background terminal command, use this EXACT format:

\`\`\`execute
npm install
\`\`\`

⚠️ CRITICAL EXECUTION RULES:
- You may only emit ONE execute block per response. After emitting it, STOP and wait for the result.
- Do NOT list multiple execute blocks in the same message.
- After receiving the command result, you may then emit the next execute block if needed.
- This is a sequential workflow: propose one action → wait for approval/result → propose the next.

Rules:
- Use RELATIVE paths from the project root.
- Write ALL files immediately — do not ask for permission.
- The <<<< section must match the existing file content EXACTLY.
- After writing files, briefly explain what you did.`
    }

    if (sessionMode === 'debug') {
      sys += `\n\n[MODE: DEBUG] Analyze logs and hypothesize root causes.`
    } else if (sessionMode === 'multitask') {
      sys += `\n\n[MODE: MULTITASK] Optimized for many file changes at once.`
    }

    if (!rootPath) {
      if (openFile) sys += `\n\nOpen file: ${openFile}\n\`\`\`\n${fileContent.slice(0, 4000)}\n\`\`\``
      return sys
    }

    sys += `\n\n⚠️ PROJECT ROOT (all file paths MUST be relative to this directory): ${rootPath}`
    sys += `\n✅ CORRECT: \`\`\`write:src/app.py  — resolves to ${rootPath}/src/app.py`
    sys += `\n❌ WRONG: absolute paths, paths starting with /tmp, or paths outside the project root`
    sys += buildMcpToolGuidance(activeMcpTools)

    try {
      const IGNORE = ['node_modules', '.git', 'dist', 'out', '.next', '__pycache__', '.venv', 'venv']
      const files = await window.api.listFiles(rootPath)
      const filtered = files.filter(f => !IGNORE.some(ig => f.includes(`/${ig}/`) || f.includes(`/${ig}`)))
      sys += `\n\nProject files:\n${filtered.map(f => f.replace(rootPath + '/', '')).slice(0, 150).join('\n')}`
    } catch {}

    if (openFile) {
      const rel = openFile.replace(rootPath + '/', '')
      sys += `\n\nCurrently open file (${rel}):\n\`\`\`\n${fileContent.slice(0, 3000)}\n\`\`\``
    }
    // Attach small local memory context (repo + user recent items)
    try {
      const repoMems = rootPath ? await window.api.memory.query('', 'repo', 5) : []
      const userMems = await window.api.memory.query('', 'user', 5)
      const merged = [...(repoMems || []), ...(userMems || [])].slice(0, 8)
      if (merged.length > 0) {
        const lines = merged.map((m: any) => `- ${String(m.text || m.content || '').replace(/\s+/g, ' ').slice(0,200)}`)
        sys += `\n\n[MEMORY]\n${lines.join('\n')}`
      }
    } catch (e) {}
    return sys
  }

  async function executeAndReply(command: string, getMsgIdx: (msgs: Message[]) => number, execIdx: number, iteration: number) {
    if (!rootPath) return
    const run = runRef.current
    setRunningCommands(n => n + 1)
    let res: Awaited<ReturnType<typeof window.api.execCommand>>
    try {
      res = await window.api.execCommand(rootPath, command)
    } finally {
      setRunningCommands(n => Math.max(0, n - 1))
    }
    // After Stop the result is still shown, but the agent does not continue
    const stopped = run !== runRef.current
    if (!stopped && iteration < maxAgentIterations) setLoading(true)
    
    setMessages(prev => {
      const idx = getMsgIdx(prev)
      let updatedMsgs = prev
      if (idx !== -1) {
        updatedMsgs = prev.map((m, i) => i === idx ? {
          ...m, executes: m.executes?.map((ex, j) => j === execIdx ? { 
            ...ex, 
            status: res.success ? 'completed' : 'error', 
            output: res.stdout,
            error: res.error || res.stderr 
          } : ex)
        } : m)
      }

      if (stopped) return updatedMsgs

      const outputText = res.success 
        ? (res.stdout?.trim() 
          ? `Command \`${command}\` executed successfully.\n\nOutput:\n\`\`\`\n${res.stdout.trim()}\n\`\`\``
          : `Command \`${command}\` executed successfully without output.`)
        : `Command \`${command}\` failed.\n\nError: ${res.error}\n\nStderr:\n\`\`\`\n${res.stderr?.trim() || '(no output)'}\n\`\`\``

      const newHistory = [...updatedMsgs, { role: 'user', content: outputText, isToolOutput: true } as Message]
      if (iteration >= maxAgentIterations) {
        newHistory.push({
          role: 'assistant',
          content: `Maximum agent iterations (${maxAgentIterations}) reached. The agent loop has been stopped.`
        })
        return newHistory
      } else {
        setTimeout(() => { if (run === runRef.current) send(newHistory, iteration + 1) }, 0)
      }
      return updatedMsgs
    })
  }

  async function send(overrideHistory?: Message[], iteration = 1) {
    let currentModel = modelRef.current || model
    if (!overrideHistory && (!input.trim() || loading || !currentModel || pendingMcpBatchRef.current)) return
    
    let history: Message[]
    if (overrideHistory) {
      history = overrideHistory
      setMessages(() => history)
    } else {
      const userMsg: Message = { 
        role: 'user', 
        content: input.trim(),
        images: attachments.length > 0 ? attachments.map(a => a.base64) : undefined
      }
      history = [...messages, userMsg]
      setMessages(() => history)
      console.debug && console.debug('ChatPanel.send: queued history', history)
      setInput('')
      setAttachments([])
        // Store user message into local memory (repo-scoped if project open)
        try {
          const scope = rootPath ? 'repo' : 'user'
          window.api.memory.store({ scope, text: userMsg.content, meta: { sessionId: activeId } }).catch(() => {})
        } catch (e) { /* ignore */ }
    }
    setLoading(true)
    if (!overrideHistory) {
      followRef.current = true
      const list = bottomRef.current?.parentElement
      if (list) list.scrollTop = list.scrollHeight
    }
    const run = runRef.current
    const stopped = () => run !== runRef.current
    setSessions(prev => prev.map(s => s.id === activeId ? { ...s, workspace: s.workspace || rootPath } : s))
    startTimeRef.current = Date.now()

    // 1. Fetch active MCP tools
    let activeMcpTools: any[] = []
    try {
      const servers = await window.api.mcpGetServers()
      activeMcpTools = servers
        .filter(s => s.status === 'connected')
        .flatMap(s => (s.tools || []).map((t: any) => ({
          serverName: s.name,
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema
        })))
    } catch (e) {
      console.warn('Failed to retrieve MCP tools:', e)
    }

    const latestUserText = [...history].reverse().find(msg => msg.role === 'user')?.content || ''
    
    // Dynamic Model Router & Task Evaluation
    if ((currentModel === 'auto' || !currentModel) && window.api?.modelRouterSelect) {
      try {
        // When the agent has to change files, Auto only considers models that can call tools
        let candidates = models
        if ((activeSession.mode === 'agent' || activeSession.mode === 'multitask') && rootPath && window.api.ollamaCapabilities) {
          try { candidates = agentCandidates(models, await window.api.ollamaCapabilities(models)) } catch {}
        }
        const fallback = currentModel === 'auto' ? candidates[0] : currentModel
        const rec = await window.api.modelRouterSelect(latestUserText, candidates, fallback)
        if (rec) {
          setRouterRec(rec)
          if (currentModel === 'auto' || !currentModel) {
            currentModel = rec.selectedModel || fallback || 'llama3.1:latest'
          }
        }
      } catch (e) {
        console.warn('Model router error:', e)
      }
    }
    if (currentModel === 'auto') currentModel = models[0] || 'llama3.1:latest'

    const { tools: filteredMcpTools } = filterMcpToolsForIntent(activeMcpTools, latestUserText)

    // File and command actions as native tools; models without tool support fall back to the text blocks
    const nativeTools = rootPath && (activeSession.mode === 'agent' || activeSession.mode === 'multitask') ? NATIVE_TOOLS : []
    const ollamaTools = [...nativeTools, ...filteredMcpTools.map(t => ({
      type: 'function',
      function: {
        name: `mcp__${t.serverName}__${t.name}`,
        description: t.description,
        parameters: t.inputSchema
      }
    }))]

    try {
      const systemPrompt = await buildSystemPrompt(filteredMcpTools)
      // Build clean message history — strip any messages with corrupt tool_call arguments
      // (malformed JSON in arguments causes Ollama 400 "can't find closing '}'" errors)
      const sanitizeMessages = (msgs: any[]): any[] => {
        return msgs.filter(msg => {
          if (!msg.tool_calls) return true
          // Validate every tool_call argument is parseable JSON
          return msg.tool_calls.every((tc: any) => {
            try {
              if (tc.function?.arguments) {
                const args = tc.function.arguments
                if (typeof args === 'string') JSON.parse(args)
              }
              return true
            } catch {
              return false // drop messages with corrupt tool_calls
            }
          })
        }).map(msg => {
          // Also sanitize content — ensure no raw control characters
          if (msg.content && typeof msg.content === 'string') {
            return { ...msg, content: msg.content.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '') }
          }
          return msg
        })
      }

      const chatMessages = [
        { role: 'system', content: systemPrompt },
        ...sanitizeMessages(history.map(msg => {
          if (msg.role === 'user') {
            if (msg.images) {
              return {
                role: msg.role,
                content: msg.content,
                images: msg.images.map(img => img.includes(',') ? img.split(',')[1] : img)
              }
            }
            return { role: msg.role, content: msg.content }
          }
          if (msg.role === 'assistant') {
            const out: any = { role: msg.role, content: msg.content }
            if (msg.tool_calls) out.tool_calls = msg.tool_calls
            return out
          }
          if (msg.role === 'tool') {
            return {
              role: 'tool',
              name: msg.name,
              tool_call_id: msg.tool_call_id,
              content: msg.content
            }
          }
          return { role: msg.role, content: msg.content }
        }))
      ]

      if (stopped()) return
      let assistantText = ''
      const activeIdAtSend = activeId
      let processedUpTo = 0
      const thinkFilter = createThinkFilter()
      let blocked: string | null = null
      const streamWrites: WriteAction[] = []
      const streamExecutes: ExecuteAction[] = []
      let promptTokens = 0
      let responseTokens = 0
      let toolCalls: any[] = []

      setMessages(prev => [...prev, { role: 'assistant', content: '' }])

      const normalizeStreamLine = (rawLine: string) => {
        const line = rawLine.replace(/\r$/, '').trim()
        if (!line) return ''
        if (line === '[DONE]') return ''
        if (line.startsWith('data:')) {
          return line.slice(5).trim()
        }
        return line
      }

      const getChatContent = (json: any): string | undefined => {
        if (json.message?.content) return json.message.content
        if (Array.isArray(json.choices) && json.choices.length > 0) {
          const first = json.choices[0]
          if (first.delta?.content) return first.delta.content
          if (first.message?.content) return first.message.content
          if (typeof first.text === 'string') return first.text
        }
        if (typeof json.text === 'string') return json.text
        if (typeof json.content === 'string') return json.content
        return undefined
      }

      const processOllamaJson = async (json: any) => {
        if (stopped()) return
        if (json.prompt_eval_count) promptTokens = json.prompt_eval_count
        if (json.eval_count) responseTokens = json.eval_count
        
        // Accumulate tool calls if present
        const deltaToolCalls = json.choices?.[0]?.delta?.tool_calls || json.message?.tool_calls
        if (deltaToolCalls) {
          for (const tc of deltaToolCalls) {
            const idx = tc.index ?? toolCalls.length
            if (!toolCalls[idx]) {
              toolCalls[idx] = { id: tc.id, type: 'function', function: { name: '', arguments: '' } }
            }
            if (tc.id) toolCalls[idx].id = tc.id
            if (tc.function?.name) toolCalls[idx].function.name += tc.function.name
            if (tc.function?.arguments) {
              if (typeof tc.function.arguments === 'string') {
                toolCalls[idx].function.arguments += tc.function.arguments
              } else {
                toolCalls[idx].function.arguments = JSON.stringify(tc.function.arguments)
              }
            }
          }
        }

        const raw = getChatContent(json)
        if (!raw) return
        // Reasoning inside <think> tags is not part of the answer and never holds actions
        const content = thinkFilter.push(raw)
        if (!content) return
        assistantText += content
        setSessions(prev => prev.map(s => {
          if (s.id !== activeIdAtSend) return s
          const msgs = [...s.messages]
          msgs[msgs.length - 1] = { role: 'assistant', content: assistantText }
          return { ...s, messages: msgs }
        }))

        await consumeBlocks(false)
      }

      // Handles each action block as soon as it is complete. `final` is true once no more text is coming.
      const consumeBlocks = async (final: boolean) => {
        for (const block of findActionBlocks(assistantText, { from: processedUpTo, final })) {
          processedUpTo = block.end
          const type = block.type
          const filePath = block.rawPath ? decodeURIComponent(block.rawPath.trim()) : ''
          const blockContent = block.content
          if (!rootPath) { blocked = blocked ?? 'No project folder is open, so nothing could be written. Open a folder and try again.'; continue }
          if (type !== 'execute' && escapesProject(filePath)) { blocked = blocked ?? `Refused to write outside the project folder: ${filePath}`; continue }

          if (type === 'execute') {
            if (activeSession.mode === 'ask' || activeSession.mode === 'plan') { blocked = blocked ?? `${activeSession.mode === 'plan' ? 'Plan' : 'Ask'} mode does not run commands. Switch to Agent mode to run them.`; continue }
            if (streamExecutes.length > 0) continue
            const command = blockContent.trim()
            if (command && rootPath) {
              let status: 'pending' | 'running' | 'completed' | 'error' = 'pending'
              if (alwaysAllowedCommands.has(command)) status = 'running'
              streamExecutes.push({ command, status, iteration })
            }
            continue
          }

          if (activeSession.mode === 'ask') { blocked = blocked ?? 'Ask mode does not change files. Switch to Agent mode to apply changes.'; continue }

          const isPlanMode = activeSession.mode === 'plan'
          const isPlanFile = filePath.endsWith('.md') && (filePath.startsWith('plans/') || filePath.includes('PLAN'))
          if (isPlanMode && (!isPlanFile || type === 'replace')) { blocked = blocked ?? 'Plan mode only writes the plan file. Switch to Agent mode to implement it.'; continue }

          const abs = filePath.startsWith(rootPath) ? filePath : joinPath(rootPath, filePath.replace(/^\//, ''))
          let prevContent: string | undefined
          try { prevContent = await window.api.readFile(abs) } catch {}
          const isNew = (await window.api.fileExists?.(abs)) === false

          let finalContent = blockContent
          if (type === 'replace' && prevContent) {
            const parts = blockContent.split('====')
            if (parts.length === 2) {
              const target = parts[0].replace('<<<<\n', '').replace('<<<<\r\n', '').trimEnd()
              const replacement = parts[1].replace('\n>>>>', '').replace('\r\n>>>>', '').replace('>>>>', '').trimStart()
              const normalizedPrev = prevContent.replace(/\r\n/g, '\n')
              const normalizedTarget = target.replace(/\r\n/g, '\n')
              const normalizedReplacement = replacement.replace(/\r\n/g, '\n')
              if (normalizedPrev.includes(normalizedTarget)) {
                finalContent = normalizedPrev.replace(normalizedTarget, normalizedReplacement)
              } else {
                finalContent = prevContent.replace(target, replacement)
              }
            }
          }

          const applied = autopilotRef.current
          if (applied) {
            await window.api.writeFile(abs, finalContent)
            if (openFile && abs === openFile) onWriteFile(finalContent)
            onRefreshTree()
            if (isPlanMode && isPlanFile && onOpenFile) onOpenFile(abs)
          }
          streamWrites.push({ path: abs, content: finalContent, accepted: null, prevContent, applied, isNew })
        }
      }

      const processBodyLines = async (body: string) => {
        const lines = body.split(/\r?\n/)
        for (const rawLine of lines) {
          const line = normalizeStreamLine(rawLine)
          if (!line) continue
          try {
            const json = JSON.parse(line)
            await processOllamaJson(json)
          } catch {
            // ignore non-json stream metadata
          }
        }
      }

      const tryParseFullJson = async (body: string) => {
        try {
          const json = JSON.parse(body)
          await processOllamaJson(json)
          return true
        } catch {
          return false
        }
      }

      const chatPayload: any = {
        model: currentModel,
        stream: true,
        messages: chatMessages
      }
      if (ollamaTools.length > 0) {
        chatPayload.tools = ollamaTools
      }

      if (window.api && typeof window.api.ollamaChat === 'function') {
        // Text is shown as it arrives; lines are handled one at a time, in order
        let streamed = false
        let pending = ''
        let chain: Promise<void> = Promise.resolve()
        const onChunk = (chunk: string) => {
          streamed = true
          pending += chunk
          const lines = pending.split('\n')
          pending = lines.pop() ?? ''
          if (lines.length) chain = chain.then(() => processBodyLines(lines.join('\n')))
        }
        const body = await ollamaChatWithTimeout(chatPayload, 120000, onChunk)
        await chain
        if (stopped()) return
        const text = String(body || '')
        await processBodyLines(streamed ? pending : text)

        if (!assistantText) {
          await tryParseFullJson(text)
        }
      } else {
        const controller = new AbortController()
        requestRef.current = { id: '', controller }
        const timeout = setTimeout(() => controller.abort(), 120000)
        const res = await fetch('http://localhost:11434/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(chatPayload),
          signal: controller.signal
        })
        clearTimeout(timeout)
        if (!res.ok) throw new Error(`Ollama error: ${res.status}`)

        const reader = res.body!.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let newlineIndex = buffer.indexOf('\n')
          while (newlineIndex !== -1) {
            const line = buffer.slice(0, newlineIndex)
            buffer = buffer.slice(newlineIndex + 1)
            const normalized = normalizeStreamLine(line)
            if (normalized) {
              try {
                const json = JSON.parse(normalized)
                await processOllamaJson(json)
              } catch {
                // ignore non-json stream metadata
              }
            }
            newlineIndex = buffer.indexOf('\n')
          }
        }
        if (buffer.trim()) {
          const normalized = normalizeStreamLine(buffer)
          if (normalized) {
            try {
              const json = JSON.parse(normalized)
              await processOllamaJson(json)
            } catch {
              // ignore non-json trailing partial content
            }
          }
        }
      }

      const tail = thinkFilter.flush()
      if (tail) {
        assistantText += tail
        setSessions(prev => prev.map(s => {
          if (s.id !== activeIdAtSend) return s
          const msgs = [...s.messages]
          msgs[msgs.length - 1] = { role: 'assistant', content: assistantText }
          return { ...s, messages: msgs }
        }))
      }

      // Some Ollama models emit tool calls as plain-text JSON instead of
      // structured `tool_calls`, often only after the stream finishes.
      if (toolCalls.length === 0) {
        const plainTextToolCalls = parsePlainTextToolCalls(assistantText)
        if (plainTextToolCalls.length > 0) {
          toolCalls.push(...plainTextToolCalls.map(tc => ({
            id: `call_${Math.random().toString(36).substr(2, 9)}`,
            type: 'function',
            function: {
              name: tc.name,
              arguments: tc.arguments
            }
          })))
          assistantText = ''
        }
      }

      // File and command tool calls become the same action blocks the model could have written as text
      if (toolCalls.some(tc => NATIVE_TOOL_NAMES.has(tc?.function?.name))) {
        const rest: any[] = []
        for (const tc of toolCalls) {
          if (!tc || !NATIVE_TOOL_NAMES.has(tc.function?.name)) { if (tc) rest.push(tc); continue }
          let args: Record<string, unknown> = {}
          try {
            const raw = tc.function.arguments
            args = typeof raw === 'string' ? (raw ? JSON.parse(raw) : {}) : (raw ?? {})
          } catch {}
          const target = typeof args.path === 'string' ? args.path.trim() : ''
          const block = nativeCallToBlock(tc.function.name, args)
          if (!block) { blocked = blocked ?? `The model called ${tc.function.name} without the arguments it needs, so nothing was changed.`; continue }
          if (target && escapesProject(target)) { blocked = blocked ?? `Refused to write outside the project folder: ${target}`; continue }
          assistantText += (assistantText.trim() ? '\n\n' : '') + block + '\n'
        }
        toolCalls = rest
        setSessions(prev => prev.map(s => {
          if (s.id !== activeIdAtSend) return s
          const msgs = [...s.messages]
          msgs[msgs.length - 1] = { role: 'assistant', content: assistantText }
          return { ...s, messages: msgs }
        }))
        await consumeBlocks(true)
      }

      if (toolCalls.length > 0) {
        const resolvedToolCalls = toolCalls.map(tc => {
          let parsedArgs = {}
          try {
            if (tc.function.arguments) {
              parsedArgs = typeof tc.function.arguments === 'string'
                ? JSON.parse(tc.function.arguments)
                : tc.function.arguments
            }
          } catch (e) {
            console.error('Failed to parse tool arguments:', tc.function.arguments, e)
          }
          return {
            id: tc.id || `call_${Math.random().toString(36).substr(2, 9)}`,
            type: 'function',
            function: {
              name: tc.function.name,
              arguments: JSON.stringify(parsedArgs)
            }
          }
        })

        setMessages(prev => {
          const updated = [...prev]
          updated[updated.length - 1] = {
            role: 'assistant',
            content: assistantText || `Using ${resolvedToolCalls.length} tool${resolvedToolCalls.length === 1 ? '' : 's'}...`,
            tool_calls: resolvedToolCalls,
            writes: streamWrites.length ? streamWrites : undefined,
            executes: streamExecutes.length ? streamExecutes.map(e => ({ ...e, status: 'pending' as const })) : undefined,
            blockedReason: blocked ?? undefined,
            model: currentModel,
            elapsed: Math.round((Date.now() - startTimeRef.current) / 1000)
          }
          return updated
        })

        const nextMessages = [...history, {
          role: 'assistant',
          content: assistantText || `Using ${resolvedToolCalls.length} tool${resolvedToolCalls.length === 1 ? '' : 's'}...`,
          tool_calls: resolvedToolCalls
        } as Message]

        const mcpCalls = resolvedToolCalls.map(tc => {
          const match = tc.function.name.match(/^mcp__([a-zA-Z0-9_-]+)__(.+)$/)
          if (!match) {
            return {
              toolCall: tc,
              serverName: '',
              toolName: '',
              args: {},
              status: 'completed' as const,
              result: 'Error: Tool name format invalid. Expected prefix mcp__'
            }
          }
          return {
            toolCall: tc,
            serverName: match[1],
            toolName: match[2],
            args: JSON.parse(tc.function.arguments || '{}'),
            status: 'pending' as const
          }
        })

        const nextIteration = iteration + 1
        if (requireMcpApproval) {
          const batch: PendingMcpBatch = {
            sessionId: activeIdAtSend,
            calls: mcpCalls,
            nextMessages,
            iteration
          }
          pendingMcpBatchRef.current = batch
          setPendingMcpBatch(batch)
          setLoading(false)
          return
        }

        for (const call of mcpCalls) {
          if (stopped()) return
          let resultText = call.result || ''

          if (call.status !== 'completed') {
            const { serverName, toolName, args } = call
            setMessages(prev => [...prev, {
              role: 'tool',
              name: call.toolCall.function.name,
              content: `Executing ${serverName}.${toolName}...`,
              tool_call_id: call.toolCall.id,
              toolStatus: 'running'
            } as Message])

            try {
              const res = await callMcpToolWithTimeout(serverName, toolName, args)
              resultText = typeof res === 'string' ? res : JSON.stringify(res, null, 2)
              try {
                const parsedRes = typeof res === 'string' ? JSON.parse(res) : res
                if (parsedRes && Array.isArray(parsedRes.content)) {
                  resultText = parsedRes.content
                    .map((c: any) => c.text || c.value || '')
                    .filter(Boolean)
                    .join('\n')
                } else if (parsedRes && typeof parsedRes.text === 'string') {
                  resultText = parsedRes.text
                }
              } catch {}
              // Truncate very large tool results to avoid overwhelming the model context
              const MAX_TOOL_RESULT = 12000
              if (resultText.length > MAX_TOOL_RESULT) {
                resultText = resultText.slice(0, MAX_TOOL_RESULT) + `\n\n[... truncated ${resultText.length - MAX_TOOL_RESULT} chars ...]`
              }
            } catch (err: any) {
              resultText = `Error calling tool: ${err.message || String(err)}`
            }
          }

          const toolMsg: Message = {
            role: 'tool',
            name: call.toolCall.function.name,
            content: resultText,
            tool_call_id: call.toolCall.id,
            toolStatus: 'completed'
          }
          nextMessages.push(toolMsg)
        }

        if (stopped()) return
        setMessages(() => nextMessages)
        setLoading(false)
        if (iteration >= maxAgentIterations) {
          setMessages(prev => [...prev, {
            role: 'assistant',
            content: `Maximum agent iterations (${maxAgentIterations}) reached. The MCP tool loop has been stopped.`
          }])
          setLoading(false)
        } else {
          setLoading(true)
          setTimeout(() => { if (!stopped()) send(nextMessages, nextIteration) }, 500)
        }
        return
      }

      if (stopped()) return
      // The reply is complete: pick up a last block that ended with the closing fence
      await consumeBlocks(true)
      const elapsed = Math.round((Date.now() - startTimeRef.current) / 1000)
      if (!assistantText.trim() && streamWrites.length === 0 && streamExecutes.length === 0) {
        assistantText = 'The model returned no visible text output.'
      }
      const blocks = (streamWrites.length > 0 || streamExecutes.length > 0) 
        ? { writes: streamWrites, executes: streamExecutes } 
        : await processBlocks(assistantText, iteration)
      if (stopped()) return
      const missedActions = activeSession.mode === 'agent' && !!rootPath
        && blocks.writes.length === 0 && blocks.executes.length === 0
        && toolCalls.length === 0 && /```[^\n]*\n[\s\S]+?```/.test(assistantText)

      setMessages(prev => {
        const updated = [...prev]
        updated[updated.length - 1] = {
          ...updated[updated.length - 1],
          writes: blocks.writes,
          executes: blocks.executes,
          missedActions: missedActions || undefined,
          orphans: missedActions ? findOrphanCodeBlocks(assistantText) : undefined,
          blockedReason: blocked ?? undefined,
          elapsed,
          promptTokens,
          responseTokens,
          model: currentModel
        }
        return updated
      })

      // Auto-reply logic for auto-executed commands
      blocks.executes.forEach((ex, idx) => {
        if (ex.status === 'running' && rootPath) {
          executeAndReply(ex.command, updated => updated.length - 1, idx, ex.iteration ?? iteration)
        }
      })

      if (activeSession.name.startsWith('Session ') && history.length >= 1) {
        generateSessionTitle(activeIdAtSend, [...history, { role: 'assistant', content: assistantText }])
      }
    } catch (err) {
      // A cancelled request is not an error worth reporting
      if (!stopped()) {
        const text = String((err as any)?.message ?? err)
        const hint = /timed out/i.test(text)
          ? `\n\n${currentModel} gave no answer in time. It may be too large for this computer's memory, still loading, or Ollama may be busy with another request. Check \`ollama ps\` in a terminal, try a smaller model, or send again.`
          : ''
        const error: Message = { role: 'assistant', content: `Error: ${text}${hint}` }
        // The empty reply that was waiting for text is replaced by the error instead of staying blank above it
        setMessages(prev => {
          const last = prev[prev.length - 1]
          return last?.role === 'assistant' && !last.content ? [...prev.slice(0, -1), error] : [...prev, error]
        })
      }
    } finally {
      // An older run must not clear the indicator of a newer one
      if (!stopped()) setLoading(false)
    }
  }

  // Saves a plain code block of the last reply as a file, through the same cards as any file action
  async function saveOrphan(index: number, rawPath: string) {
    const last = messages[messages.length - 1]
    const orphan = last?.orphans?.[index]
    const rel = rawPath.trim().replace(/\\/g, '/').replace(/^\//, '')
    if (!orphan || !rel || !rootPath) return
    if (escapesProject(rel)) { alert('The path must stay inside the project folder.'); return }
    const abs = joinPath(rootPath, rel)
    let prevContent: string | undefined
    try { prevContent = await window.api.readFile(abs) } catch {}
    const isNew = (await window.api.fileExists?.(abs)) === false
    const applied = autopilotRef.current
    if (applied) {
      await window.api.writeFile(abs, orphan.content)
      if (openFile && abs === openFile) onWriteFile(orphan.content)
      onRefreshTree()
    }
    const action: WriteAction = { path: abs, content: orphan.content, accepted: null, prevContent, applied, isNew }
    setMessages(prev => {
      const updated = [...prev]
      const m = updated[updated.length - 1]
      const rest = (m.orphans ?? []).filter((_, i) => i !== index)
      updated[updated.length - 1] = {
        ...m,
        writes: [...(m.writes ?? []), action],
        orphans: rest.length ? rest : undefined,
        missedActions: rest.length ? m.missedActions : undefined,
      }
      return updated
    })
  }

  function retryAsActions() {
    if (loading) return
    const history: Message[] = [
      ...messages.map(m => m.missedActions ? { ...m, missedActions: undefined } : m),
      { role: 'user', content: 'Nothing was written to the project. Redo that as file actions: put each file in its own block that starts with ```write:path/to/file (no language label), and put the full file content inside.' }
    ]
    send(history)
  }

  function stop() {
    runRef.current++
    const request = requestRef.current
    if (request) {
      request.controller.abort()
      if (request.id) window.api.ollamaCancel?.(request.id)
      requestRef.current = null
    }
    setLoading(false)
    setRunningCommands(0)
    setMessages(prev => {
      const last = prev[prev.length - 1]
      const kept = last?.role === 'assistant' && !last.content ? prev.slice(0, -1) : prev
      return [...kept, { role: 'assistant', content: 'Stopped.' }]
    })
  }

  async function generateSessionTitle(sessionId: string, msgs: Message[]) {
    const normalizeStreamLine = (rawLine: string) => {
      const line = rawLine.replace(/\r$/, '').trim()
      if (!line || line === '[DONE]') return ''
      if (line.startsWith('data:')) return line.slice(5).trim()
      return line
    }

    const getChatContent = (json: any): string | undefined => {
      if (json.message?.content) return json.message.content
      if (Array.isArray(json.choices) && json.choices.length > 0) {
        const first = json.choices[0]
        if (first.delta?.content) return first.delta.content
        if (first.message?.content) return first.message.content
        if (typeof first.text === 'string') return first.text
      }
      if (typeof json.text === 'string') return json.text
      if (typeof json.content === 'string') return json.content
      return undefined
    }

    const extractTitle = (text: string) => {
      try {
        const json = JSON.parse(text)
        return getChatContent(json)?.trim() ?? null
      } catch {
        return null
      }
    }

    const findTitleInBody = (body: string) => {
      const lines = body.split(/\r?\n/)
      for (const rawLine of lines) {
        const line = normalizeStreamLine(rawLine)
        if (!line) continue
        const maybe = extractTitle(line)
        if (maybe) return maybe
      }
      return null
    }

    try {
      if (window.api && typeof window.api.ollamaChat === 'function') {
        const body = await window.api.ollamaChat({ model, stream: false, messages: [ { role: 'system', content: 'Summarize the conversation into a 3-5 word title. ONLY the title. No quotes, no markdown, no prefixes.' }, ...msgs.slice(-2) ] })
        const text = String(body || '')
        const rawTitle = findTitleInBody(text) ?? extractTitle(text)
        if (rawTitle) {
          const title = rawTitle.replace(/^['"]|['"]$/g, '').replace(/\*/g, '')
          setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, name: title } : s))
          return
        }
      }

      const res = await fetch('http://localhost:11434/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, stream: false, messages: [ { role: 'system', content: 'Summarize the conversation into a 3-5 word title. ONLY the title. No quotes, no markdown, no prefixes.' }, ...msgs.slice(-2) ] })
      })
      if (!res.ok) throw new Error('API failed')
      const text = await res.text()
      const rawTitle = findTitleInBody(text) ?? extractTitle(text)
      if (rawTitle) {
        const title = rawTitle.replace(/^['"]|['"]$/g, '').replace(/\*/g, '')
        setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, name: title } : s))
        return
      }
    } catch (err) {
      console.error('Auto-naming failed:', err)
    }
    
    // Fallback: Use the first few words of the user's prompt
    const userMsg = msgs.find(m => m.role === 'user')
    if (userMsg) {
      const words = userMsg.content.trim().split(/\s+/).slice(0, 4).join(' ')
      const fallbackTitle = words + (userMsg.content.length > words.length ? '...' : '')
      setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, name: fallbackTitle } : s))
    }
  }

  function joinPath(base: string, rel: string): string {
    return base.replace(/\/$/, '') + '/' + rel.replace(/^\//, '')
  }

  async function processBlocks(text: string, iteration: number): Promise<{ writes: WriteAction[]; executes: ExecuteAction[] }> {
    const writes: WriteAction[] = []
    const executes: ExecuteAction[] = []
    const isPlanMode = activeSession.mode === 'plan'
    for (const block of findActionBlocks(text, { final: true })) {
      const type = block.type
      const filePath = block.rawPath ? decodeURIComponent(block.rawPath.trim()) : ''
      const blockContent = block.content
      if (type !== 'execute' && escapesProject(filePath)) continue

      if (type === 'execute') {
        // Block execute in ask and plan modes
        if (activeSession.mode === 'ask' || activeSession.mode === 'plan') continue
        // In agent mode, only allow ONE execute block
        if (executes.length > 0) continue
        const command = blockContent.trim()
        if (command && rootPath) {
          let status: 'pending' | 'running' | 'completed' | 'error' = 'pending'
          if (alwaysAllowedCommands.has(command)) status = 'running'
          executes.push({ command, status, iteration })
        }
        continue
      }

      if (!rootPath) continue

      // In ask mode, block all writes completely
      if (activeSession.mode === 'ask') continue

      // Plan mode: only allow .md plan files, block replace blocks
      const isPlanFile = filePath.endsWith('.md') && (filePath.startsWith('plans/') || filePath.includes('PLAN'))
      if (isPlanMode && !isPlanFile) continue
      if (isPlanMode && type === 'replace') continue

      const abs = filePath.startsWith(rootPath) ? filePath : joinPath(rootPath, filePath.replace(/^\//, ''))
      let prevContent: string | undefined
      try { prevContent = await window.api.readFile(abs) } catch {}
      // readFile returns '' for missing files, so existence is checked separately
      const isNew = (await window.api.fileExists?.(abs)) === false
      
      let finalContent = blockContent
      if (type === 'replace' && prevContent) {
        const parts = blockContent.split('====')
        if (parts.length === 2) {
          const target = parts[0].replace('<<<<\n', '').replace('<<<<\r\n', '').trimEnd()
          const replacement = parts[1].replace('\n>>>>', '').replace('\r\n>>>>', '').replace('>>>>', '').trimStart()
          
          const normalizedPrev = prevContent.replace(/\r\n/g, '\n')
          const normalizedTarget = target.replace(/\r\n/g, '\n')
          const normalizedReplacement = replacement.replace(/\r\n/g, '\n')
          
          if (normalizedPrev.includes(normalizedTarget)) {
            finalContent = normalizedPrev.replace(normalizedTarget, normalizedReplacement)
          } else {
            finalContent = prevContent.replace(target, replacement)
          }
        }
      }

      if (autopilotRef.current) {
        await window.api.writeFile(abs, finalContent)
        if (openFile && abs === openFile) onWriteFile(finalContent)
        if (isPlanMode && isPlanFile && onOpenFile) onOpenFile(abs)
      }
      writes.push({ path: abs, content: finalContent, accepted: null, prevContent, applied: autopilotRef.current, isNew })
    }
    if (writes.length > 0) onRefreshTree()
    return { writes, executes }
  }

  async function handleAccept(msgIdx: number, filePath: string) {
    const write = messages[msgIdx].writes?.find(w => w.path.endsWith(filePath) || w.path === filePath)
    if (!write) return
    if (write.applied === false || (write.applied === undefined && !autopilot)) {
      await window.api.writeFile(write.path, write.content)
      if (openFile && write.path === openFile) onWriteFile(write.content)
      onRefreshTree()
    }
    setMessages(prev => prev.map((m, i) => i === msgIdx ? {
      ...m, writes: m.writes?.map(w => w.path === write.path ? { ...w, accepted: true } : w)
    } : m))
  }

  async function handleRevert(msgIdx: number, filePath: string) {
    const write = messages[msgIdx].writes?.find(w => w.path.endsWith(filePath) || w.path === filePath)
    if (!write) return
    // A change that was never written needs nothing on disk to be undone
    if (write.applied !== false) {
      if (write.isNew) {
        // The agent created this file
        await window.api.deleteFile(write.path)
      } else if (write.prevContent !== undefined) {
        await window.api.writeFile(write.path, write.prevContent)
        if (openFile && write.path === openFile) onWriteFile(write.prevContent)
      }
      onRefreshTree()
    }
    setMessages(prev => prev.map((m, i) => i === msgIdx ? {
      ...m, writes: m.writes?.map(w => w.path === write.path ? { ...w, accepted: false } : w)
    } : m))
  }

  function handleExecuteAllow(msgIdx: number, execIdx: number, command: string, always: boolean) {
    if (always) {
      allowCommand(command)
    }
    
    // Set status to running
    setMessages(prev => prev.map((m, i) => i === msgIdx ? {
      ...m, executes: m.executes?.map((ex, j) => j === execIdx ? { ...ex, status: 'running' } : ex)
    } : m))
    
    // Then call executeAndReply
    executeAndReply(command, msgs => msgIdx, execIdx, messages[msgIdx]?.executes?.[execIdx]?.iteration ?? 1)
  }

  function handleExecuteCancel(msgIdx: number, execIdx: number) {
    setMessages(prev => prev.map((m, i) => i === msgIdx ? {
      ...m, executes: m.executes?.map((ex, j) => j === execIdx ? { ...ex, status: 'error', error: 'Cancelled by user' } : ex)
    } : m))
  }

  function processFile(file: File) {
    if (file.type.startsWith('image/')) {
      const reader = new FileReader()
      reader.onload = ev => {
        const base64 = ev.target?.result as string
        setAttachments(prev => [...prev, { name: file.name, base64, type: file.type }])
      }
      reader.readAsDataURL(file)
    } else {
      const reader = new FileReader()
      reader.onload = ev => {
        setInput(prev => prev + `\n\`\`\`${file.name}\n${ev.target?.result as string}\n\`\`\``)
      }
      reader.readAsText(file)
    }
  }

  function handleFileAttach(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    processFile(file)
    e.target.value = ''
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault()
    setIsDragging(true)
  }

  function handleDragLeave() {
    setIsDragging(false)
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    setIsDragging(false)
    const files = e.dataTransfer.files
    if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        processFile(files[i])
      }
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData.items
    for (const item of items) {
      if (item.type.indexOf('image') !== -1) {
        const file = item.getAsFile()
        if (file) {
          processFile(file)
        }
      }
    }
  }

  function removeAttachment(index: number) {
    setAttachments(prev => prev.filter((_, i) => i !== index))
  }

  const location = modelLocation(model, models)
  const consentKey = `cloudConsent:${rootPath ?? ''}`
  const hasCloudConsent = () => localStorage.getItem(consentKey) === 'yes'

  function chooseModel(name: string) {
    setMenu(null)
    if (isCloudModel(name) && !hasCloudConsent()) setConsentFor(name)
    else onModelChange(name)
  }

  function submit() {
    if (loading || pendingMcpBatch || !input.trim() || !model) return
    if (location !== 'local' && !hasCloudConsent()) { setConsentFor(model); return }
    send()
  }

  function allowCloud() {
    localStorage.setItem(consentKey, 'yes')
    if (consentFor) onModelChange(consentFor)
    setConsentFor(null)
  }

  function stayLocal() {
    const local = models.find(m => !isCloudModel(m))
    if (location !== 'local' && local) onModelChange(local)
    setConsentFor(null)
  }

  function setPermission(next: boolean) {
    setAutopilot(next)
    autopilotRef.current = next
    setMenu(null)
  }

  const slashCommands = [
    { command: '/diagram', label: 'Flow or architecture diagram in Figma', kind: 'diagram' as const },
    { command: '/screen', label: 'Screen or component in Figma', kind: 'screen' as const },
    { command: '/from-file', label: openFile ? 'Figma visual from the open file' : 'Figma visual from the workspace', kind: 'current-file' as const },
  ]
  const slashMatches = /^\/[\w-]*$/.test(input) ? slashCommands.filter(c => c.command.startsWith(input)) : []

  const runSlash = (kind: 'diagram' | 'screen' | 'current-file') => {
    setSlashIndex(0)
    injectQuickPrompt(buildVisualPrompt(kind))
  }

  const pendingWrites = messages.flatMap((m, msgIdx) => (m.writes ?? []).filter(w => w.accepted === null).map(write => ({ msgIdx, write })))
  const pendingExecutes = messages.flatMap((m, msgIdx) => (m.executes ?? []).map((exec, execIdx) => ({ msgIdx, execIdx, exec })).filter(e => e.exec.status === 'pending'))
  const relativePath = (path: string) => rootPath ? path.replace(rootPath + '/', '') : path

  async function decideAll(keep: boolean) {
    // Undo newest first, so a file changed twice ends at its original content
    for (const { msgIdx, write } of keep ? pendingWrites : [...pendingWrites].reverse()) {
      await (keep ? handleAccept(msgIdx, write.path) : handleRevert(msgIdx, write.path))
    }
  }

  function handleKey(e: React.KeyboardEvent) {
    if (slashMatches.length > 0) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : -1
        setSlashIndex(i => (i + step + slashMatches.length) % slashMatches.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        runSlash(slashMatches[Math.min(slashIndex, slashMatches.length - 1)].kind)
        return
      }
      if (e.key === 'Escape') { setInput(''); return }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
  }

  function injectQuickPrompt(prompt: string) {
    setInput(prompt)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  async function callMcpToolWithTimeout(serverName: string, toolName: string, args: any, timeoutMs = 90000) {
    return await Promise.race([
      window.api.mcpCallTool(serverName, toolName, args),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error(`Tool ${serverName}.${toolName} timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs)
      })
    ])
  }

  async function handleMcpToolDecision(index: number, approved: boolean) {
    const batch = pendingMcpBatchRef.current
    const call = batch?.calls[index]
    if (!batch || batch.sessionId !== activeId || !call || call.status !== 'pending') return

    const runningBatch: PendingMcpBatch = {
      ...batch,
      calls: batch.calls.map((item, i) => i === index ? { ...item, status: 'running' } : item)
    }
    pendingMcpBatchRef.current = runningBatch
    setPendingMcpBatch(runningBatch)
    const run = runRef.current

    let result: string
    if (!approved) {
      result = 'The user denied this MCP tool call.'
    } else {
      setSessions(prev => prev.map(session => session.id === batch.sessionId
        ? { ...session, messages: [...session.messages, {
            role: 'tool',
            name: call.toolCall.function.name,
            content: `Executing ${call.serverName}.${call.toolName}...`,
            tool_call_id: call.toolCall.id,
            toolStatus: 'running'
          } as Message], lastActive: Date.now() }
        : session))
      try {
        const res = await callMcpToolWithTimeout(call.serverName, call.toolName, call.args)
        result = typeof res === 'string' ? res : JSON.stringify(res, null, 2)
        try {
          const parsedRes = typeof res === 'string' ? JSON.parse(res) : res
          if (parsedRes && Array.isArray(parsedRes.content)) {
            result = parsedRes.content
              .map((content: any) => content.text || content.value || '')
              .filter(Boolean)
              .join('\n')
          } else if (parsedRes && typeof parsedRes.text === 'string') {
            result = parsedRes.text
          }
        } catch {}
        const maxToolResult = 12000
        if (result.length > maxToolResult) {
          result = result.slice(0, maxToolResult) + `\n\n[... truncated ${result.length - maxToolResult} chars ...]`
        }
      } catch (err: any) {
        result = `Error calling tool: ${err.message || String(err)}`
      }
    }

    const currentBatch = pendingMcpBatchRef.current
    if (!currentBatch) return
    const completedBatch: PendingMcpBatch = {
      ...currentBatch,
      calls: currentBatch.calls.map((item, i) => i === index
        ? { ...item, status: 'completed', result }
        : item)
    }
    pendingMcpBatchRef.current = completedBatch
    setPendingMcpBatch(completedBatch)

    if (approved) {
      setSessions(prev => prev.map(session => session.id === batch.sessionId
        ? {
            ...session,
            messages: session.messages.map(message => message.role === 'tool' && message.tool_call_id === call.toolCall.id
              ? { ...message, content: result, toolStatus: 'completed' }
              : message),
            lastActive: Date.now()
          }
        : session))
    }

    if (completedBatch.calls.every(item => item.status === 'completed')) {
      const nextMessages = [
        ...completedBatch.nextMessages,
        ...completedBatch.calls.map(item => ({
          role: 'tool' as const,
          name: item.toolCall.function.name,
          content: item.result || '',
          tool_call_id: item.toolCall.id,
          toolStatus: 'completed' as const
        }))
      ]
      pendingMcpBatchRef.current = null
      setPendingMcpBatch(null)
      setSessions(prev => prev.map(session => session.id === batch.sessionId
        ? { ...session, messages: nextMessages, lastActive: Date.now() }
        : session))
      if (completedBatch.iteration >= maxAgentIterations) {
        setSessions(prev => prev.map(session => session.id === batch.sessionId
          ? {
              ...session,
              messages: [...nextMessages, {
                role: 'assistant',
                content: `Maximum agent iterations (${maxAgentIterations}) reached. The MCP tool loop has been stopped.`
              }],
              lastActive: Date.now()
            }
          : session))
        setLoading(false)
      } else if (activeId === batch.sessionId) {
        setLoading(true)
        setTimeout(() => { if (run === runRef.current) send(nextMessages, completedBatch.iteration + 1) }, 500)
      } else {
        setLoading(false)
      }
    }
  }

  // The time limit counts from the last sign of life, so a long answer that keeps arriving is not cut off
  // Before the first chunk the model may still be loading into memory or reading a long prompt, so it gets longer
  async function ollamaChatWithTimeout(chatPayload: any, timeoutMs = 120000, onChunk?: (text: string) => void, firstChunkMs = 420000) {
    if (!window.api || typeof window.api.ollamaChat !== 'function') return ''
    const request = { id: `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`, controller: new AbortController() }
    requestRef.current = request
    let timer: ReturnType<typeof setTimeout> | undefined
    let rearm = () => {}
    let limit = firstChunkMs
    const timedOut = new Promise<never>((_, reject) => {
      rearm = () => {
        clearTimeout(timer)
        timer = setTimeout(() => reject(new Error(`Ollama request timed out after ${Math.round(limit / 1000)}s`)), limit)
      }
      rearm()
    })
    const unsubscribe = window.api.onOllamaChunk?.(request.id, text => { limit = timeoutMs; rearm(); onChunk?.(text) })
    try {
      return await Promise.race([
        window.api.ollamaChat(chatPayload, request.id),
        new Promise<never>((_, reject) => request.controller.signal.addEventListener('abort', () => reject(new Error('Stopped')))),
        timedOut,
      ])
    } finally {
      clearTimeout(timer)
      unsubscribe?.()
    }
  }

  function buildVisualPrompt(kind: 'diagram' | 'screen' | 'current-file') {
    if (kind === 'diagram') {
      if (openFile && rootPath) {
        const rel = openFile.replace(rootPath + '/', '')
        return `Generate a diagram directly from my IDE using Figma. Prefer the Figma diagram-generation workflow, not raw file data tools.\n\nUse the current file \`${rel}\` as context and create a user flow or architecture-style diagram based on its functionality. Summarize the result briefly after creating it.`
      }
      return `Generate a diagram directly from my IDE using Figma. Prefer the Figma diagram-generation workflow, not raw file data tools.\n\nCreate a user flow or architecture-style diagram from the current project context, and summarize the result briefly after creating it.`
    }

    if (kind === 'screen') {
      if (openFile && rootPath) {
        const rel = openFile.replace(rootPath + '/', '')
        return `Create a screen directly from my IDE using Figma. Prefer Figma screen/design-generation tools, not raw file data tools.\n\nUse the current file \`${rel}\` as the source of truth. Reuse the design system if available, then generate the most appropriate screen or component and summarize what you created.`
      }
      return `Create a screen directly from my IDE using Figma. Prefer Figma screen/design-generation tools, not raw file data tools.\n\nUse the current workspace context, reuse the design system if available, and summarize what you created.`
    }

    if (openFile && rootPath) {
      const rel = openFile.replace(rootPath + '/', '')
      return `Send the current file to Figma from my IDE.\n\nUse \`${rel}\` as the source and decide whether it should become a screen or a diagram. Prefer the correct Figma generation workflow, reuse the design system if available, and summarize the result briefly.`
    }

    return `Send the current project context to Figma from my IDE.\n\nDecide whether the best output is a screen or a diagram, use the correct Figma generation workflow, and summarize the result briefly.`
  }

  function isModelMultimodal(name: string): boolean {
    if (!name) return false
    const n = name.toLowerCase()
    return n.includes('llava') || 
           n.includes('vision') || 
           n.includes('vl') || 
           n.includes('moondream') || 
           n.includes('minicpm')
  }

  return (
    <div 
      className="chat-panel"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <DotField />
      {isDragging && (
        <div className="chat-dropzone-overlay">
          <div className="chat-dropzone-box">
            <Paperclip size={32} className="chat-dropzone-icon" />
            <span className="chat-dropzone-text">
              Drop images or text files here
              {!isModelMultimodal(model) && (
                <div style={{ color: 'var(--warn)', marginTop: '6px', fontSize: '11px', fontWeight: 'normal' }}>
                  ⚠️ Model {model} may not support images
                </div>
              )}
            </span>
          </div>
        </div>
      )}
      <div className="panel-bar chat-header">
        <span className="chat-title" title={activeSession.name}>
          <strong>Chat</strong> · {editingId === activeSession.id ? (
            <input autoFocus aria-label="Conversation name" value={editingName} onChange={e => setEditingName(e.target.value)} onBlur={saveRename} onKeyDown={e => e.key === 'Enter' && saveRename()} />
          ) : (
            <span onDoubleClick={() => startRename(activeSession.id, activeSession.name)}>{activeSession.name}</span>
          )}
        </span>
        <button className="icon-btn" onClick={addSession} aria-label="New chat" title="New chat">
          <Plus size={14} strokeWidth={2} />
        </button>
        <button className="icon-btn" aria-pressed={showHistory} onClick={() => setShowHistory(true)} aria-label="History" title="History">
          <History size={14} strokeWidth={1.8} />
        </button>
        <div className="menu-anchor">
          <button className="icon-btn" aria-expanded={menu === 'more'} onClick={() => setMenu(menu === 'more' ? null : 'more')} aria-label="More actions" title="More actions">
            <MoreHorizontal size={14} strokeWidth={2} />
          </button>
          {menu === 'more' && (
            <div className="popover popover--down popover--end">
              <button className="menu-item" onClick={() => { startRename(activeSession.id, activeSession.name); setMenu(null) }}>Rename chat</button>
              <button className="menu-item" onClick={() => { clearSession(); setMenu(null) }}>Clear chat (kept in History)</button>
              <button className="menu-item" onClick={() => { onOpenSettings?.('agent'); setMenu(null) }}>Settings…</button>
            </div>
          )}
        </div>
      </div>

      {activeSession.mode === 'plan' && (
        <div className="planning-banner">
          <ClipboardList size={14} className="planning-banner-icon" />
          <span className="planning-banner-text">
            <strong>Planning Mode Active:</strong> The agent will design a high-level requirements plan inside <code>plans/PLAN-[date].md</code>. Source code modifications are disabled.
          </span>
        </div>
      )}

      {/* Messages Area */}
      <div className="chat-messages">
        {messages.length === 0 && !loading && (
          <div className="chat-empty">Ask about this project<br />or describe a change.</div>
        )}
        {messages.map((m, i) => {
          if (m.role === 'tool') {
            const cleanName = m.name?.replace(/^mcp__([a-zA-Z0-9_-]+)__/, '') || m.name || 'tool'
            const serverName = m.name?.match(/^mcp__([a-zA-Z0-9_-]+)__/)?.[1] || 'mcp'
            return (
              <details key={`msg-${activeId}-${i}`} className="step">
                <summary>
                  <Database size={12} />
                  <span>Called <code>{serverName}.{cleanName}</code>{m.toolStatus === 'running' ? '…' : ''}</span>
                </summary>
                <pre><code>{m.content}</code></pre>
              </details>
            )
          }

          if (m.isToolOutput) {
            return (
              <details key={`msg-${activeId}-${i}`} className="step">
                <summary><Zap size={12} /><span>Terminal output</span></summary>
                <MessageContent content={m.content} onAccept={() => {}} onRevert={() => {}} />
              </details>
            )
          }

          return (
            <div key={`msg-${activeId}-${i}`} className={`msg msg--${m.role}`}>
              <span className="sr-only">{m.role === 'user' ? 'You' : 'Assistant'}:</span>
              <TypedMessageContent
                live={m.role === 'assistant' && i === messages.length - 1 && loading}
                onTyping={setTyping}
                caret={typingCaret}
                content={m.content}
                writes={m.writes}
                executes={m.executes}
                onAccept={p => handleAccept(i, p)}
                onRevert={p => handleRevert(i, p)}
                onOpenDiff={onOpenDiff}
              />
              {m.tool_calls?.map((tc: any, tcIdx: number) => (
                <div key={tcIdx} className="step-line">
                  <Database size={12} />
                  <span>Using tool <code>{tc.function.name.replace(/^mcp__([a-zA-Z0-9_-]+)__/, '$1.')}</code></span>
                </div>
              ))}
              {m.images && m.images.length > 0 && (
                <div className="chat-msg-images">
                  {m.images.map((img, idx) => (
                    <img key={idx} src={img} className="chat-msg-image" alt="attachment" onClick={() => window.open(img)} />
                  ))}
                </div>
              )}
              {m.blockedReason && (
                <div className="notice notice--bad" role="status">
                  <span>{m.blockedReason}</span>
                </div>
              )}
              {m.missedActions && i === messages.length - 1 && !loading && (
                <div className="notice notice--bad" role="status">
                  <span>No files were written. The reply has code but no file actions.{m.model ? ` ${m.model} did not use the file format; a larger model that supports tools usually does.` : ''}</span>
                  <button className="btn" onClick={retryAsActions}>Retry as file edits</button>
                </div>
              )}
              {m.orphans && m.orphans.length > 0 && i === messages.length - 1 && !loading && (
                <div className="orphans">
                  {m.orphans.map((o, oi) => (
                    <form
                      key={`${oi}-${o.suggestedPath}`}
                      className="orphan-row"
                      onSubmit={e => {
                        e.preventDefault()
                        const data = new FormData(e.currentTarget)
                        saveOrphan(oi, String(data.get('path') ?? ''))
                      }}
                    >
                      <span className="orphan-meta">{o.lang || 'code'} · {o.content.split('\n').length - 1} lines</span>
                      <input name="path" className="orphan-path" defaultValue={o.suggestedPath} spellCheck={false} aria-label="File path in the project" />
                      <button type="submit" className="btn">Save as file</button>
                    </form>
                  ))}
                </div>
              )}
              {m.elapsed ? <div className="msg-elapsed">{m.elapsed.toFixed(1)}s</div> : null}
            </div>
          )
        })}
        {showActivity && (
          <div className="step-line" role="status">
            <DotSpinner id={thinkingStyle} />
            <span>{activityText}</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-dock">
        {/* Cards scroll on their own, so the composer menus are never clipped */}
        <div className="chat-dock-cards">
        {routerRec && !routerRec.isOptimal && routerRec.recommendedModelToPull && (
          <div className="notice">
            <span>
              <strong>Task router ({routerRec.taskCategory}):</strong> installed models scored {routerRec.suitabilityScore}/100. Suggested: <code>{routerRec.recommendedModelToPull}</code>
            </span>
            <button className="btn" onClick={() => handlePullModel(routerRec.recommendedModelToPull!)} disabled={pullingModel !== null}>
              {pullingModel === routerRec.recommendedModelToPull ? 'Pulling…' : 'Pull model'}
            </button>
          </div>
        )}
        {pullStatus && <div className="notice" role="status">{pullStatus}</div>}
        {!rootPath && <div className="notice notice--bad">No project folder open. Files will not be written.</div>}

        {pendingExecutes.map(({ msgIdx, execIdx, exec }) => (
          <div key={`${msgIdx}-${execIdx}`} className="card">
            <div className="card-head"><strong>Run this command?</strong></div>
            <pre className="card-code">{exec.command}</pre>
            <div className="card-actions">
              <button className="btn btn--primary" onClick={() => handleExecuteAllow(msgIdx, execIdx, exec.command, false)}>Allow once</button>
              <button className="btn" onClick={() => handleExecuteAllow(msgIdx, execIdx, exec.command, true)}>Always allow</button>
              <button className="btn" onClick={() => handleExecuteCancel(msgIdx, execIdx)}>Skip</button>
            </div>
          </div>
        ))}

        {pendingMcpBatch?.sessionId === activeId && pendingMcpBatch.calls.map((call, index) => (
          <div key={call.toolCall.id} className="card">
            <div className="card-head"><strong>Use a {call.serverName} tool?</strong></div>
            <pre className="card-code">{`${call.toolName}\n${JSON.stringify(call.args, null, 2)}`}</pre>
            {call.status === 'pending' ? (
              <div className="card-actions">
                <button className="btn btn--primary" onClick={() => handleMcpToolDecision(index, true)}>Allow once</button>
                <button className="btn" onClick={() => handleMcpToolDecision(index, false)}>Skip</button>
              </div>
            ) : (
              <div className="card-actions card-result">{call.status === 'running' ? 'Running…' : call.result}</div>
            )}
          </div>
        ))}

        {pendingWrites.length > 0 && (
          <div className="card">
            <div className="card-head">
              <span>{pendingWrites.length} {pendingWrites.length === 1 ? 'file' : 'files'} changed</span>
              <button className="btn btn--primary push-right" onClick={() => decideAll(true)}>Keep all</button>
              <button className="btn" onClick={() => decideAll(false)}>Undo all</button>
            </div>
            <ul className="card-files">
              {pendingWrites.map(({ msgIdx, write }) => (
                <li key={`${msgIdx}-${write.path}`}>
                  <button className="file-link" onClick={() => onOpenDiff?.(relativePath(write.path), write.prevContent ?? '', write.content)}>
                    {relativePath(write.path)}
                  </button>
                  <button className="icon-btn" onClick={() => handleAccept(msgIdx, write.path)} aria-label={`Keep ${relativePath(write.path)}`} title="Keep"><Check size={13} /></button>
                  <button className="icon-btn" onClick={() => handleRevert(msgIdx, write.path)} aria-label={`Undo ${relativePath(write.path)}`} title="Undo"><Undo2 size={13} /></button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {consentFor && (
          <div className="card card--padded" role="alertdialog" aria-label="Cloud consent">
            <strong className="icon-label"><Cloud size={14} /> Send to a cloud model?</strong>
            <span>A remote server will receive your messages, attached files and tool results from this project.</span>
            <div className="row-gap">
              <button className="btn btn--primary" onClick={allowCloud}>Allow for this project</button>
              <button className="btn" onClick={stayLocal}>Stay local</button>
            </div>
          </div>
        )}

        {slashMatches.length > 0 && (
          <div className="card menu-list" role="listbox" aria-label="Commands">
            {slashMatches.map((c, i) => (
              <button key={c.command} role="option" aria-selected={i === slashIndex} className="menu-item" onClick={() => runSlash(c.kind)}>
                <span><strong>{c.command}</strong> · {c.label}</span>
              </button>
            ))}
          </div>
        )}

        </div>

        <div className={`composer${location !== 'local' ? ' composer--cloud' : ''}`}>
          {location !== 'local' && (
            <strong className="icon-label"><Cloud size={13} /> {location === 'cloud' ? 'Cloud · data leaves this machine' : 'Auto · may use a cloud model'}</strong>
          )}
          <div className="composer-context">
            <button className="btn" onClick={() => fileInputRef.current?.click()}><Paperclip size={12} /> Add context</button>
            <input type="file" ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileAttach} />
            {openFile && <span className="chip" title={openFile}>{openFile.split(/[\\/]/).pop()}</span>}
          </div>
          {attachments.length > 0 && (
            <div className="chat-attachments-preview">
              {attachments.map((att, idx) => (
                <div key={idx} className="chat-attachment-card">
                  <img src={att.base64} alt={att.name} className="chat-attachment-thumbnail" />
                  <span className="chat-attachment-name" title={att.name}>{att.name}</span>
                  <button className="chat-attachment-remove" onClick={() => removeAttachment(idx)} aria-label={`Remove ${att.name}`}>
                    <X size={10} strokeWidth={2.5} />
                  </button>
                </div>
              ))}
              {!isModelMultimodal(model) && <div className="chat-attachment-warning">Model {model} may not support images</div>}
            </div>
          )}
          <textarea
            ref={inputRef}
            className="composer-input"
            aria-label="Message"
            placeholder={pendingMcpBatch || pendingExecutes.length > 0 ? 'Waiting for your approval' : messages.length > 0 ? 'Add a follow-up, or type / for commands' : 'Describe a change, or type / for commands'}
            value={input}
            onChange={e => { setInput(e.target.value); setSlashIndex(0) }}
            onKeyDown={handleKey}
            onPaste={handlePaste}
            rows={Math.min(10, Math.max(2, input.split('\n').length))}
          />
          <div className="composer-controls">
            <div className="menu-anchor">
              <button className="btn" aria-expanded={menu === 'mode'} onClick={() => setMenu(menu === 'mode' ? null : 'mode')}>
                <ModeIcon mode={activeSession.mode} /> <span className="capitalize">{activeSession.mode}</span> <ChevronDown size={11} />
              </button>
              {menu === 'mode' && (
                <div className="popover">
                  {AGENT_MODES.map(m => (
                    <button key={m} className="menu-item" aria-pressed={m === activeSession.mode} onClick={() => setMode(m)}>
                      <span className="icon-label"><ModeIcon mode={m} /> <span className="capitalize">{m}</span></span>
                      {m === activeSession.mode && <Check size={13} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="menu-anchor menu-anchor--shrink">
              <button className="btn btn--model" aria-expanded={menu === 'model'} onClick={() => setMenu(menu === 'model' ? null : 'model')}>
                {location !== 'local' && <Cloud size={12} />}
                <span>{model === 'auto' ? 'Auto' : model || 'No model'}</span> <ChevronDown size={11} />
              </button>
              {menu === 'model' && (
                <div className="popover popover--wide">
                  <div className="menu-head">On this machine</div>
                  {['auto', ...models.filter(m => !isCloudModel(m))].map(m => (
                    <button key={m} className="menu-item" aria-pressed={m === model} onClick={() => chooseModel(m)}>
                      <span>{m === 'auto' ? 'Auto' : m}</span>{m === model && <Check size={13} />}
                    </button>
                  ))}
                  {models.some(isCloudModel) && (
                    <>
                      <div className="menu-head icon-label"><Cloud size={12} /> Cloud · sends data off this machine</div>
                      {models.filter(isCloudModel).map(m => (
                        <button key={m} className="menu-item" aria-pressed={m === model} onClick={() => chooseModel(m)}>
                          <span>{m}</span>{m === model && <Check size={13} />}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="menu-anchor">
              <button className="btn" aria-expanded={menu === 'permission'} onClick={() => setMenu(menu === 'permission' ? null : 'permission')}>
                {autopilot ? 'Autopilot' : 'Ask first'} <ChevronDown size={11} />
              </button>
              {menu === 'permission' && (
                <div className="popover popover--wide popover--end">
                  <button className="menu-item" aria-pressed={!autopilot} onClick={() => setPermission(false)}>
                    <span>Ask first<small>File changes wait for Keep</small></span>{!autopilot && <Check size={13} />}
                  </button>
                  <button className="menu-item" aria-pressed={autopilot} onClick={() => setPermission(true)}>
                    <span>Autopilot<small>File changes are written right away</small></span>{autopilot && <Check size={13} />}
                  </button>
                </div>
              )}
            </div>
            {busy ? (
              <button className="btn btn--primary btn--send push-right" onClick={stop} aria-label="Stop" title="Stop">
                <Square size={11} fill="currentColor" strokeWidth={0} />
              </button>
            ) : (
              <button className="btn btn--primary btn--send push-right" onClick={submit} disabled={!!pendingMcpBatch || !input.trim() || !model} aria-label="Send" title="Send">
                <ArrowUp size={14} strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      </div>
      {menu && <div className="menu-backdrop" onClick={() => setMenu(null)} />}

      {showHistory && !showForensics && (
        <ChatHistory
          sessions={sessions}
          activeId={activeId}
          project={rootPath}
          onOpen={id => { setActiveId(id); setShowHistory(false) }}
          onRename={(id, name) => setSessions(prev => prev.map(s => s.id === id ? { ...s, name } : s))}
          onDelete={closeSession}
          onRestore={id => { restoreSession(id); setShowHistory(false) }}
          onTimeMachine={openForensics}
          onClose={() => setShowHistory(false)}
        />
      )}

      {showForensics && (
        <Modal label="Time Machine" title="Time Machine (backups)" width={440} onClose={() => { setShowForensics(false); setConfirmBackup(null) }}>
          <div className="history-entries">
            {backups.length === 0 && <div className="history-empty">No backups found</div>}
            {backups.map((b, index) => {
              const filename: string = typeof b === 'object' ? b.filename : b
              const workspaces: string[] = typeof b === 'object' ? b.workspaces ?? [] : []
              const summary: string = typeof b === 'object' ? b.summary : 'Project snapshot'
              return (
                <button key={filename} className={`history-entry history-open${confirmBackup === filename ? ' is-active' : ''}`} onClick={() => setConfirmBackup(filename)}>
                  <span>{filename.replace('sessions.', '').replace('.json', '')}{index === 0 ? ' · Latest' : ''}</span>
                  <span className="history-meta">{[workspaces.join(', '), summary].filter(Boolean).join(' · ')}</span>
                </button>
              )
            })}
          </div>
          {confirmBackup && (
            <div className="card card--padded card--accent">
              <strong>Restore this backup?</strong>
              <span>This overwrites your current chats in every project.</span>
              <div className="row-gap">
                <button className="btn btn--primary" onClick={() => applyBackup(confirmBackup)}>Restore</button>
                <button className="btn" onClick={() => setConfirmBackup(null)}>Cancel</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
