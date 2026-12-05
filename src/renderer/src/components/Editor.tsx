import React, { useRef, useEffect, useState } from 'react'
import MonacoEditor, { type Monaco } from '@monaco-editor/react'
import type { editor } from 'monaco-editor'
import { defineMonacoThemes, useTheme } from '../theme'
import { Search, Replace, Braces, WrapText, Save } from 'lucide-react'

interface Props {
  path: string | null
  content: string
  onChange: (v: string) => void
  onSave: (v: string) => void
  onSaveAs?: (v: string) => void
  sessions?: any[]
  onRestoreSession?: (id: string) => void
  onOpenFolder?: () => void
}

function getLanguage(path: string | null): string {
  if (!path) return 'plaintext'
  const ext = path.split('.').pop() || ''
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    py: 'python', md: 'markdown', json: 'json', css: 'css', html: 'html',
    sh: 'shell', yaml: 'yaml', yml: 'yaml', rs: 'rust', go: 'go'
  }
  return map[ext] || 'plaintext'
}

function getBreadcrumbs(path: string | null): string[] {
  if (!path) return []
  // Show last 3 segments for brevity
  const parts = path.split('/')
  return parts.slice(-3)
}

export default function Editor({ path, content, onChange, onSave, onSaveAs, sessions, onRestoreSession, onOpenFolder }: Props) {
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null)
  const [wordWrap, setWordWrap] = useState<'on' | 'off'>('on')

  const theme = useTheme()

  function handleMount(ed: editor.IStandaloneCodeEditor, monaco: Monaco) {
    editorRef.current = ed

    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSave(ed.getValue())
    })
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyS, () => {
      onSaveAs?.(ed.getValue())
    })
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyF, () => {
      ed.getAction('actions.find')?.run()
    })
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyH, () => {
      ed.getAction('editor.action.startFindReplaceAction')?.run()
    })
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyG, () => {
      ed.getAction('editor.action.nextMatchFindAction')?.run()
    })
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyG, () => {
      ed.getAction('editor.action.previousMatchFindAction')?.run()
    })
  }

  function triggerFind() {
    editorRef.current?.getAction('actions.find')?.run()
    editorRef.current?.focus()
  }

  // Commands sent by the application menu
  useEffect(() => {
    function onCommand(e: Event) {
      const command = (e as CustomEvent<string>).detail
      const ed = editorRef.current
      if (!ed) return
      ed.focus()
      if (command === 'cut' || command === 'copy' || command === 'paste') (window as any).api.editCommand?.(command)
      else ed.trigger('menu', command, null)
    }
    window.addEventListener('editor-command', onCommand)
    return () => window.removeEventListener('editor-command', onCommand)
  }, [])

  function triggerReplace() {
    editorRef.current?.getAction('editor.action.startFindReplaceAction')?.run()
    editorRef.current?.focus()
  }

  function toggleWordWrap() {
    const next = wordWrap === 'on' ? 'off' : 'on'
    setWordWrap(next)
    editorRef.current?.updateOptions({ wordWrap: next })
  }

  function formatDocument() {
    editorRef.current?.getAction('editor.action.formatDocument')?.run()
  }

  return (
    <div className="editor-container">
      {path ? (
        <>
          {/* Action bar */}
          <div className="editor-breadcrumb">
            <div className="breadcrumb-actions">
              <button data-tooltip="Find: Search text in this file (⌘F)" onClick={triggerFind} className="bc-btn">
                <Search size={15} strokeWidth={1.8} />
              </button>
              <button data-tooltip="Replace: Find and replace text (⌘H)" onClick={triggerReplace} className="bc-btn">
                <Replace size={15} strokeWidth={1.8} />
              </button>
              <button data-tooltip="Format Code: Clean up layout and indentation" onClick={formatDocument} className="bc-btn">
                <Braces size={15} strokeWidth={1.8} />
              </button>
              <button
                data-tooltip={wordWrap === 'on' ? 'Word Wrap: On (Toggle wrapping)' : 'Word Wrap: Off (Toggle wrapping)'}
                onClick={toggleWordWrap}
                className={`bc-btn ${wordWrap === 'on' ? 'bc-btn--active' : ''}`}
              >
                <WrapText size={15} strokeWidth={1.8} />
              </button>

              <div className="bc-divider" />

              <button data-tooltip="Save: Persist changes to disk (⌘S)" data-tooltip-align="right" onClick={() => onSave(editorRef.current?.getValue() || content)} className="bc-btn bc-btn--save">
                <Save size={15} strokeWidth={1.8} />
                Save
              </button>
              <button data-tooltip="Save As: Save file to a new path (⌘⇧S)" data-tooltip-align="right" onClick={() => onSaveAs?.(editorRef.current?.getValue() || content)} className="bc-btn bc-btn--save-as">
                <Save size={15} strokeWidth={1.8} />
                Save As
              </button>
            </div>
          </div>

          <div className="editor-monaco">
          <MonacoEditor
            height="100%"
            language={getLanguage(path)}
            value={content}
            theme={theme === 'light' ? 'glass-light' : 'glass-dark'}
            beforeMount={defineMonacoThemes}
            onChange={v => onChange(v || '')}
            onMount={handleMount}
            options={{
              fontSize: 14,
              minimap: { enabled: false },
              wordWrap,
              find: {
                addExtraSpaceOnTop: false,
                autoFindInSelection: 'never',
                seedSearchStringFromSelection: 'always'
              }
            }}
          />
          </div>
        </>
      ) : (() => {
        const recentSessions = (sessions || [])
          .filter((s: any) => !s.isDeleted)
          .sort((a: any, b: any) => (b.lastActive || b.createdAt || 0) - (a.lastActive || a.createdAt || 0))
          .slice(0, 3);

        return (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            width: '100%',
            padding: '40px',
            color: 'var(--fg)',
            fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
            background: 'linear-gradient(135deg, var(--solid) 0%, var(--solid) 100%)',
            overflowY: 'auto'
          }}>
            {/* Logo or Icon */}
            <div style={{
              fontSize: '40px',
              marginBottom: '16px',
              background: 'linear-gradient(45deg, var(--accent), var(--accent))',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              fontWeight: 800,
              letterSpacing: '-1px',
              lineHeight: '1.3'
            }}>
              Agentic IDE
            </div>

            <div style={{
              fontSize: '13px',
              color: 'var(--muted)',
              marginBottom: '32px',
              textAlign: 'center',
              maxWidth: '420px',
              lineHeight: '1.5'
            }}>
              Un entorno de desarrollo potenciado por Inteligencia Artificial. Abre una carpeta de proyecto o restaura una sesión reciente.
            </div>

            {/* CTA Button */}
            <button 
              onClick={onOpenFolder}
              style={{
                padding: '10px 24px',
                fontSize: '13px',
                fontWeight: 600,
                color: 'var(--fg)',
                background: 'var(--accent)',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                boxShadow: '0 4px 12px rgba(14, 99, 156, 0.3)',
                marginBottom: '48px'
              }}
              onMouseOver={(e) => e.currentTarget.style.background = 'var(--accent-hover)'}
              onMouseOut={(e) => e.currentTarget.style.background = 'var(--accent)'}
            >
              Abrir carpeta de proyecto
            </button>

            {/* Recent Sessions */}
            {recentSessions.length > 0 && (
              <div style={{ width: '100%', maxWidth: '600px' }}>
                <div style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '1.2px',
                  color: 'var(--muted)',
                  marginBottom: '16px',
                  borderBottom: '1px solid var(--line)',
                  paddingBottom: '8px'
                }}>
                  Restaurar sesión reciente
                </div>
                
                <div style={{ display: 'grid', gap: '12px' }}>
                  {recentSessions.map((s: any) => {
                    const projectPath = s.workspace || '';
                    const projectName = projectPath ? projectPath.split(/[\\/]/).pop() : 'Ninguno';
                    const openTabs = s.tabs || [];
                    const openFilesText = openTabs.length > 0
                      ? openTabs.map((t: string) => t.split(/[\\/]/).pop()).join(', ')
                      : 'Sin archivos abiertos';
                    const activeModel = s.model || 'Default Model';

                    return (
                      <div
                        key={s.id}
                        onClick={() => onRestoreSession && onRestoreSession(s.id)}
                        style={{
                          padding: '16px',
                          background: 'var(--solid)',
                          border: '1px solid var(--line)',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          transition: 'all 0.2s ease',
                          textAlign: 'left'
                        }}
                        onMouseOver={(e) => {
                          e.currentTarget.style.borderColor = 'var(--accent)';
                          e.currentTarget.style.background = 'var(--surface)';
                          e.currentTarget.style.transform = 'translateY(-2px)';
                        }}
                        onMouseOut={(e) => {
                          e.currentTarget.style.borderColor = 'var(--line)';
                          e.currentTarget.style.background = 'var(--solid)';
                          e.currentTarget.style.transform = 'translateY(0)';
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--fg)' }}>{s.name}</span>
                          {s.mode && (
                            <span style={{
                              fontSize: '9px',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              background: s.mode === 'plan' ? '#c2780e' : s.mode === 'ask' ? '#1f8244' : 'var(--accent)',
                              color: 'var(--fg)',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              letterSpacing: '0.5px'
                            }}>
                              {s.mode}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: 'var(--muted)' }}>
                          <div>
                            <strong style={{ color: 'var(--muted)' }}>Proyecto:</strong> {projectName}
                          </div>
                          <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            <strong style={{ color: 'var(--muted)' }}>Archivos abiertos:</strong> {openFilesText}
                          </div>
                          <div>
                            <strong style={{ color: 'var(--muted)' }}>Modelo:</strong> {activeModel}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  )
}
