import { release } from 'os'
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  openFolder: () => ipcRenderer.invoke('open-folder'),
  readDir: (p: string) => ipcRenderer.invoke('read-dir', p),
  readFile: (p: string) => ipcRenderer.invoke('read-file', p),
  writeFile: (p: string, content: string) => ipcRenderer.invoke('write-file', p, content),
  saveDialog: (defaultPath: string, content: string) => ipcRenderer.invoke('save-dialog', defaultPath, content),
  listFiles: (p: string) => ipcRenderer.invoke('list-files', p),
  fileExists: (p: string) => ipcRenderer.invoke('file-exists', p),
  deleteFile: (p: string) => ipcRenderer.invoke('delete-file', p),
  renameFile: (oldP: string, newP: string) => ipcRenderer.invoke('rename-file', oldP, newP),
  showContextMenu: (p: string, isDir: boolean) => ipcRenderer.invoke('show-context-menu', p, isDir),
  getGitStatus: (p: string) => ipcRenderer.invoke('git-status', p),
  gitCommit: (p: string, msg: string) => ipcRenderer.invoke('git-commit', p, msg),
  gitGetStagedDiff: (p: string) => ipcRenderer.invoke('git-get-staged-diff', p),
  gitGetFileDiff: (p: string, f: string) => ipcRenderer.invoke('git-get-file-diff', p, f),
  gitStage: (p: string, f: string) => ipcRenderer.invoke('git-stage', p, f),
  gitUnstage: (p: string, f: string) => ipcRenderer.invoke('git-unstage', p, f),
  gitPush: (p: string) => ipcRenderer.invoke('git-push', p),
  gitPull: (p: string) => ipcRenderer.invoke('git-pull', p),
  gitFetch: (p: string) => ipcRenderer.invoke('git-fetch', p),
  gitLog: (p: string) => ipcRenderer.invoke('git-log', p),
  githubLogin: () => ipcRenderer.invoke('github-login'),
  gitIsRepo: (p: string) => ipcRenderer.invoke('git-is-repo', p),
  gitInit: (p: string) => ipcRenderer.invoke('git-init', p),
  gitRemoteAdd: (p: string, name: string, url: string) => ipcRenderer.invoke('git-remote-add', p, name, url),
  gitGetRemote: (p: string) => ipcRenderer.invoke('git-get-remote', p),
  gitPushUpstream: (p: string, branch: string) => ipcRenderer.invoke('git-push-upstream', p, branch),
  githubCreateRepo: (token: string, name: string, isPrivate: boolean, desc: string) => ipcRenderer.invoke('github-create-repo', token, name, isPrivate, desc),
  loadSessions: () => ipcRenderer.invoke('load-sessions'),
  saveSessions: (data: string) => ipcRenderer.invoke('save-sessions', data),
  listBackups: () => ipcRenderer.invoke('list-backups'),
  restoreBackup: (name: string) => ipcRenderer.invoke('restore-backup', name),
  execCommand: (cwd: string, command: string) => ipcRenderer.invoke('exec-command', cwd, command),
  platform: {
    os: process.platform,
    material: process.platform === 'darwin' || (process.platform === 'win32' && Number(release().split('.')[2]) >= 22621)
  },
  setTheme: (preference: string, theme: string) => ipcRenderer.invoke('set-theme', preference, theme),
  setAppMenu: (menus: unknown) => ipcRenderer.invoke('set-app-menu', menus),
  onMenuRun: (cb: (id: string) => void) => {
    const listener = (_e: unknown, id: string) => cb(id)
    ipcRenderer.on('menu-run', listener)
    return () => { ipcRenderer.removeListener('menu-run', listener) }
  },
  editCommand: (command: 'cut' | 'copy' | 'paste') => ipcRenderer.invoke('edit-command', command),
  terminalCreate: (id: string, cwd: string, profile?: string) => ipcRenderer.invoke('terminal-create', id, cwd, profile),
  terminalProfiles: () => ipcRenderer.invoke('terminal-profiles'),
  terminalWrite: (id: string, data: string) => ipcRenderer.invoke('terminal-write', id, data),
  terminalResize: (id: string, cols: number, rows: number) => ipcRenderer.invoke('terminal-resize', id, cols, rows),
  terminalKill: (id: string) => ipcRenderer.invoke('terminal-kill', id),
  getHistoricalSessions: () => ipcRenderer.invoke('get-historical-sessions'),
  ollamaTags: () => ipcRenderer.invoke('ollama-tags'),
  ollamaCapabilities: (names: string[]) => ipcRenderer.invoke('ollama-capabilities', names),
  ollamaChat: (payload: object, requestId?: string) => ipcRenderer.invoke('ollama-chat', payload, requestId),
  onOllamaChunk: (requestId: string, cb: (text: string) => void) => {
    const channel = `ollama-chunk-${requestId}`
    const listener = (_e: unknown, text: string) => cb(text)
    ipcRenderer.on(channel, listener)
    return () => { ipcRenderer.removeListener(channel, listener) }
  },
  ollamaCancel: (requestId: string) => ipcRenderer.invoke('ollama-cancel', requestId),
  mcpGetConfig: () => ipcRenderer.invoke('mcp-get-config'),
  mcpSaveConfig: (config: any) => ipcRenderer.invoke('mcp-save-config', config),
  mcpGetServers: () => ipcRenderer.invoke('mcp-get-servers'),
  mcpRestartServer: (name: string) => ipcRenderer.invoke('mcp-restart-server', name),
  mcpCallTool: (serverName: string, toolName: string, args: any) => ipcRenderer.invoke('mcp-call-tool', serverName, toolName, args),
  memory: {
    store: (item: any) => ipcRenderer.invoke('memory-store', item),
    query: (q: string, scope?: string, limit?: number) => ipcRenderer.invoke('memory-query', q, scope, limit),
    all: () => ipcRenderer.invoke('memory-all')
  },
  onTerminalData: (id: string, cb: (data: string) => void) => {
    ipcRenderer.on(`terminal-data-${id}`, (_e, data) => cb(data))
  },
  onTerminalExit: (id: string, cb: () => void) => {
    ipcRenderer.once(`terminal-exit-${id}`, () => cb())
  },
  offTerminalData: (id: string) => {
    ipcRenderer.removeAllListeners(`terminal-data-${id}`)
  },
  onFileChanged: (cb: (data: { event: string, path: string }) => void) => {
    ipcRenderer.on('file-changed', (_e, data) => cb(data))
  },
  offFileChanged: () => {
    ipcRenderer.removeAllListeners('file-changed')
  },
  // ── A2A Protocol ──────────────────────────────────────────────────────────
  a2aGetStatus: () => ipcRenderer.invoke('a2a-get-status'),
  a2aGetConfig: () => ipcRenderer.invoke('a2a-get-config'),
  a2aSaveConfig: (config: any) => ipcRenderer.invoke('a2a-save-config', config),
  a2aGetLogs: () => ipcRenderer.invoke('a2a-get-logs'),
  a2aDiscoverAgent: (url: string) => ipcRenderer.invoke('a2a-discover-agent', url),
  a2aDelegateTask: (agentName: string, prompt: string, skill?: string) =>
    ipcRenderer.invoke('a2a-delegate-task', agentName, prompt, skill),
  // ── MCP Host Server ───────────────────────────────────────────────────────
  mcpHostGetStatus: () => ipcRenderer.invoke('mcp-host-get-status'),
  mcpHostGetConfig: () => ipcRenderer.invoke('mcp-host-get-config'),
  mcpHostSaveConfig: (config: any) => ipcRenderer.invoke('mcp-host-save-config', config),
  // ── Model Router & Model Management ─────────────────────────────────────
  modelRouterSelect: (prompt: string, installedModels?: string[], fallbackModel?: string) =>
    ipcRenderer.invoke('model-router-select', prompt, installedModels, fallbackModel),
  ollamaPullModel: (modelName: string) => ipcRenderer.invoke('ollama-pull-model', modelName)
})
