# Agentic IDE

Agentic IDE is a desktop development environment that combines a VS Code-style workspace with local AI models, tool execution, and agent interoperability. It is built with Electron, React, and TypeScript, and uses Ollama for local inference.

## Features

- **Code workspace:** open a project folder, browse and edit files with Monaco, and use an integrated terminal.
- **Git tools:** inspect changes and diffs, stage or unstage files, commit, fetch, pull, and push.
- **AI coding assistant:** chat with local Ollama models in Agent, Plan, Debug, Multitask, and Ask modes. Generated file changes require review by default; Autopilot is an explicit opt-in.
- **MCP client:** connect to configured MCP servers over stdio, SSE, or Streamable HTTP. Connected tools can be called by the assistant.
- **MCP server:** optionally expose the open project to authenticated external MCP clients over SSE at `http://localhost:3101/sse`.
- **A2A support:** discover remote agents and delegate tasks using an Agent Card and JSON-RPC task endpoints.
- **Model routing:** classify prompts by task, select a suitable installed model, and recommend a model based on the device when needed.
- **Session history and memory:** persist conversations, restore session backups, and retain user- or project-scoped context.

## Requirements

- Node.js 20.19 or later and npm
- [Ollama](https://ollama.com/) installed and running
- At least one Ollama model, for example:

  ```bash
  ollama pull llama3.1:8b
  ```

Some MCP servers may have additional runtime or credential requirements.

## Run locally

```bash
git clone https://github.com/diegofernandini/agentic-ide.git
cd agentic-ide
npm install
npm run dev
```

In the app, open a project folder and choose an installed model from the chat panel. Select **Auto** to route prompts to a suitable installed model. The assistant can use the active project context and, when connected, MCP tools.

## MCP connections

Manage MCP connections from the dashboard's **MCP Connections** tab. Connections can use:

- **stdio** — a local command and arguments
- **SSE** — a remote MCP endpoint
- **Streamable HTTP** — a remote MCP endpoint, optionally with HTTP headers

Configure the server command, URL, transport, environment variables, or headers in the MCP settings. Example configurations:

```json
{
  "mcpServers": {
    "local-server": {
      "command": "npx",
      "args": ["-y", "<mcp-server-package>"],
      "env": {}
    },
    "remote-server": {
      "url": "https://example.com/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer <your-token>"
      }
    }
  }
}
```

The app also provides an MCP host for external clients. It is disabled by default; enable it from the dashboard's **MCP Host** tab. Requests require the bearer token shown in the generated client configuration. File access is restricted to the open project, and every requested file write and shell command requires approval in the IDE before it runs. File-write prompts show the destination and a content preview. The host listens on `127.0.0.1` on port `3101` by default and rejects cross-origin browser requests.

## Agent-to-Agent (A2A)

The A2A panel lets you discover remote agents, configure agents, delegate tasks, and inspect task results and logs. The local A2A server is disabled by default; enable it from the panel's **Server Access** section. It listens on `127.0.0.1` and requires the generated bearer token shown there for both the Agent Card and task endpoints. Browser cross-origin requests are rejected:

- Agent Card: `http://127.0.0.1:3100/.well-known/agent.json`
- JSON-RPC endpoint: `http://127.0.0.1:3100/a2a`

Include `Authorization: Bearer <token>` when connecting an A2A client. Keep the token private. Incoming tasks are handled with Ollama. Model selection can use the task skill and the configured skill-to-model mapping.

## Development

```bash
npm test       # Run tests
npm run build  # Build the application
npm run dist   # Build and package installers
```

## Notes

- Ollama runs locally at `http://127.0.0.1:11434` by default.
- MCP server integrations are configurable; credentials and any extra MCP server packages must be provided separately.
- The MCP host and A2A server bind to localhost by default.
- The project defines packaging targets for Windows, macOS, and Linux in `package.json`.
