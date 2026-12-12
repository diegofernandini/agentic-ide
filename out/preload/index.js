"use strict";
const os = require("os");
const electron = require("electron");
electron.contextBridge.exposeInMainWorld("api", {
  openFolder: () => electron.ipcRenderer.invoke("open-folder"),
  readDir: (p) => electron.ipcRenderer.invoke("read-dir", p),
  readFile: (p) => electron.ipcRenderer.invoke("read-file", p),
  writeFile: (p, content) => electron.ipcRenderer.invoke("write-file", p, content),
  saveDialog: (defaultPath, content) => electron.ipcRenderer.invoke("save-dialog", defaultPath, content),
  listFiles: (p) => electron.ipcRenderer.invoke("list-files", p),
  fileExists: (p) => electron.ipcRenderer.invoke("file-exists", p),
  deleteFile: (p) => electron.ipcRenderer.invoke("delete-file", p),
  renameFile: (oldP, newP) => electron.ipcRenderer.invoke("rename-file", oldP, newP),
  showContextMenu: (p, isDir) => electron.ipcRenderer.invoke("show-context-menu", p, isDir),
  getGitStatus: (p) => electron.ipcRenderer.invoke("git-status", p),
  gitCommit: (p, msg) => electron.ipcRenderer.invoke("git-commit", p, msg),
  gitGetStagedDiff: (p) => electron.ipcRenderer.invoke("git-get-staged-diff", p),
  gitGetFileDiff: (p, f) => electron.ipcRenderer.invoke("git-get-file-diff", p, f),
  gitStage: (p, f) => electron.ipcRenderer.invoke("git-stage", p, f),
  gitUnstage: (p, f) => electron.ipcRenderer.invoke("git-unstage", p, f),
  gitPush: (p) => electron.ipcRenderer.invoke("git-push", p),
  gitPull: (p) => electron.ipcRenderer.invoke("git-pull", p),
  gitFetch: (p) => electron.ipcRenderer.invoke("git-fetch", p),
  gitLog: (p) => electron.ipcRenderer.invoke("git-log", p),
  githubLogin: () => electron.ipcRenderer.invoke("github-login"),
  gitIsRepo: (p) => electron.ipcRenderer.invoke("git-is-repo", p),
  gitInit: (p) => electron.ipcRenderer.invoke("git-init", p),
  gitRemoteAdd: (p, name, url) => electron.ipcRenderer.invoke("git-remote-add", p, name, url),
  gitGetRemote: (p) => electron.ipcRenderer.invoke("git-get-remote", p),
  gitPushUpstream: (p, branch) => electron.ipcRenderer.invoke("git-push-upstream", p, branch),
  githubCreateRepo: (token, name, isPrivate, desc) => electron.ipcRenderer.invoke("github-create-repo", token, name, isPrivate, desc),
  loadSessions: () => electron.ipcRenderer.invoke("load-sessions"),
  saveSessions: (data) => electron.ipcRenderer.invoke("save-sessions", data),
  listBackups: () => electron.ipcRenderer.invoke("list-backups"),
  restoreBackup: (name) => electron.ipcRenderer.invoke("restore-backup", name),
  execCommand: (cwd, command) => electron.ipcRenderer.invoke("exec-command", cwd, command),
  platform: {
    os: process.platform,
    material: process.platform === "darwin" || process.platform === "win32" && Number(os.release().split(".")[2]) >= 22621
  },
  setTheme: (preference, theme) => electron.ipcRenderer.invoke("set-theme", preference, theme),
  setAppMenu: (menus) => electron.ipcRenderer.invoke("set-app-menu", menus),
  onMenuRun: (cb) => {
    const listener = (_e, id) => cb(id);
    electron.ipcRenderer.on("menu-run", listener);
    return () => {
      electron.ipcRenderer.removeListener("menu-run", listener);
    };
  },
  editCommand: (command) => electron.ipcRenderer.invoke("edit-command", command),
  terminalCreate: (id, cwd, profile) => electron.ipcRenderer.invoke("terminal-create", id, cwd, profile),
  terminalProfiles: () => electron.ipcRenderer.invoke("terminal-profiles"),
  terminalWrite: (id, data) => electron.ipcRenderer.invoke("terminal-write", id, data),
  terminalResize: (id, cols, rows) => electron.ipcRenderer.invoke("terminal-resize", id, cols, rows),
  terminalKill: (id) => electron.ipcRenderer.invoke("terminal-kill", id),
  getHistoricalSessions: () => electron.ipcRenderer.invoke("get-historical-sessions"),
  ollamaTags: () => electron.ipcRenderer.invoke("ollama-tags"),
  ollamaCapabilities: (names) => electron.ipcRenderer.invoke("ollama-capabilities", names),
  ollamaChat: (payload, requestId) => electron.ipcRenderer.invoke("ollama-chat", payload, requestId),
  onOllamaChunk: (requestId, cb) => {
    const channel = `ollama-chunk-${requestId}`;
    const listener = (_e, text) => cb(text);
    electron.ipcRenderer.on(channel, listener);
    return () => {
      electron.ipcRenderer.removeListener(channel, listener);
    };
  },
  ollamaCancel: (requestId) => electron.ipcRenderer.invoke("ollama-cancel", requestId),
  mcpGetConfig: () => electron.ipcRenderer.invoke("mcp-get-config"),
  mcpSaveConfig: (config) => electron.ipcRenderer.invoke("mcp-save-config", config),
  mcpGetServers: () => electron.ipcRenderer.invoke("mcp-get-servers"),
  mcpRestartServer: (name) => electron.ipcRenderer.invoke("mcp-restart-server", name),
  mcpCallTool: (serverName, toolName, args) => electron.ipcRenderer.invoke("mcp-call-tool", serverName, toolName, args),
  memory: {
    store: (item) => electron.ipcRenderer.invoke("memory-store", item),
    query: (q, scope, limit) => electron.ipcRenderer.invoke("memory-query", q, scope, limit),
    all: () => electron.ipcRenderer.invoke("memory-all")
  },
  onTerminalData: (id, cb) => {
    electron.ipcRenderer.on(`terminal-data-${id}`, (_e, data) => cb(data));
  },
  onTerminalExit: (id, cb) => {
    electron.ipcRenderer.once(`terminal-exit-${id}`, () => cb());
  },
  offTerminalData: (id) => {
    electron.ipcRenderer.removeAllListeners(`terminal-data-${id}`);
  },
  onFileChanged: (cb) => {
    electron.ipcRenderer.on("file-changed", (_e, data) => cb(data));
  },
  offFileChanged: () => {
    electron.ipcRenderer.removeAllListeners("file-changed");
  },
  // ── A2A Protocol ──────────────────────────────────────────────────────────
  a2aGetStatus: () => electron.ipcRenderer.invoke("a2a-get-status"),
  a2aGetConfig: () => electron.ipcRenderer.invoke("a2a-get-config"),
  a2aSaveConfig: (config) => electron.ipcRenderer.invoke("a2a-save-config", config),
  a2aGetLogs: () => electron.ipcRenderer.invoke("a2a-get-logs"),
  a2aDiscoverAgent: (url) => electron.ipcRenderer.invoke("a2a-discover-agent", url),
  a2aDelegateTask: (agentName, prompt, skill) => electron.ipcRenderer.invoke("a2a-delegate-task", agentName, prompt, skill),
  // ── MCP Host Server ───────────────────────────────────────────────────────
  mcpHostGetStatus: () => electron.ipcRenderer.invoke("mcp-host-get-status"),
  mcpHostGetConfig: () => electron.ipcRenderer.invoke("mcp-host-get-config"),
  mcpHostSaveConfig: (config) => electron.ipcRenderer.invoke("mcp-host-save-config", config),
  // ── Model Router & Model Management ─────────────────────────────────────
  modelRouterSelect: (prompt, installedModels, fallbackModel) => electron.ipcRenderer.invoke("model-router-select", prompt, installedModels, fallbackModel),
  ollamaPullModel: (modelName) => electron.ipcRenderer.invoke("ollama-pull-model", modelName)
});
