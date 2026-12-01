import { afterEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs'
import * as http from 'http'
import * as os from 'os'
import * as path from 'path'
import { McpHostManager, McpHostServer, resolveWorkspacePath } from './mcp-server'

const temporaryDirectories: string[] = []

function createTemporaryDirectory(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-ide-mcp-'))
  temporaryDirectories.push(directory)
  return directory
}

function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = http.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      if (!address || typeof address === 'string') {
        probe.close()
        reject(new Error('Could not determine an available port'))
        return
      }
      probe.close(error => error ? reject(error) : resolve(address.port))
    })
  })
}

function request(
  port: number,
  requestPath: string,
  headers: http.OutgoingHttpHeaders = {},
  method = 'GET',
  body?: string
): Promise<{ status: number; response?: http.IncomingMessage }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: requestPath, method, headers }, res => {
      if (method === 'GET' && requestPath === '/sse' && res.statusCode === 200) {
        resolve({ status: res.statusCode, response: res })
        return
      }
      res.resume()
      res.on('end', () => resolve({ status: res.statusCode || 0 }))
    })
    req.once('error', reject)
    if (body) req.write(body)
    req.end()
  })
}

function waitForSseEvent(stream: http.IncomingMessage, eventName: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    const timeout = setTimeout(() => {
      stream.off('data', onData)
      reject(new Error(`MCP ${eventName} event timed out`))
    }, 2000)
    const onData = (chunk: Buffer) => {
      data += chunk.toString()
      const match = data.match(new RegExp(`event: ${eventName}\\ndata: ([^\\r\\n]+)`))
      if (!match) return
      clearTimeout(timeout)
      stream.off('data', onData)
      resolve(match[1])
    }
    stream.on('data', onData)
  })
}

async function callTool(
  port: number,
  accessToken: string,
  name: string,
  args: Record<string, string>
): Promise<any> {
  const sse = await request(port, '/sse', { Authorization: `Bearer ${accessToken}` })
  const stream = sse.response
  if (!stream) throw new Error('MCP SSE stream did not open')

  try {
    const endpoint = await waitForSseEvent(stream, 'endpoint')
    const responsePromise = waitForSseEvent(stream, 'message')
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args }
    })
    const postResult = await request(port, endpoint, {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body)
    }, 'POST', body)
    if (postResult.status !== 202) throw new Error(`MCP tool request failed: HTTP ${postResult.status}`)
    return JSON.parse(await responsePromise)
  } finally {
    stream.destroy()
  }
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

describe('MCP host security', () => {
  it('creates a disabled host with a generated bearer token by default', () => {
    const manager = new McpHostManager(createTemporaryDirectory())

    expect(manager.config.enabled).toBe(false)
    expect(manager.config.accessToken).toMatch(/^[a-f0-9]{64}$/)
    expect(manager.getStatus().running).toBe(false)
  })

  it('starts the host when it is explicitly enabled in the dashboard config', async () => {
    const manager = new McpHostManager(createTemporaryDirectory())
    try {
      await manager.saveConfig({
        ...manager.config,
        port: await getAvailablePort(),
        enabled: true
      })
      expect(manager.getStatus().running).toBe(true)
    } finally {
      await manager.stop()
    }
  })

  it('rejects sibling-prefix paths outside the workspace', () => {
    const parent = createTemporaryDirectory()
    const workspace = path.join(parent, 'project')
    const sibling = path.join(parent, 'project-secrets')
    fs.mkdirSync(workspace)
    fs.mkdirSync(sibling)
    fs.writeFileSync(path.join(sibling, 'secret.txt'), 'secret')
    fs.symlinkSync(sibling, path.join(workspace, 'linked-secrets'), process.platform === 'win32' ? 'junction' : 'dir')

    expect(() => resolveWorkspacePath(workspace, '../project-secrets/secret.txt')).toThrow(
      'Path must be within the project root'
    )
    expect(() => resolveWorkspacePath(workspace, 'linked-secrets/secret.txt')).toThrow(
      'Path must be within the project root'
    )
    expect(resolveWorkspacePath(workspace, 'new/file.txt', true)).toBe(path.join(workspace, 'new', 'file.txt'))
  })

  it('requires a bearer token and rejects cross-origin requests', async () => {
    const port = await getAvailablePort()
    const server = new McpHostServer({ port, enabled: true, accessToken: 'test-token' })
    await server.start()

    try {
      expect((await request(port, '/sse')).status).toBe(401)
      expect((await request(port, '/sse', {
        Authorization: 'Bearer test-token',
        Origin: 'https://untrusted.example'
      })).status).toBe(403)

      const authorized = await request(port, '/sse', { Authorization: 'Bearer test-token' })
      expect(authorized.status).toBe(200)
      authorized.response?.destroy()
    } finally {
      await server.stop()
    }
  })

  it('requires approval before writing and leaves the workspace unchanged when denied', async () => {
    const port = await getAvailablePort()
    const accessToken = 'test-token'
    const workspace = createTemporaryDirectory()
    const server = new McpHostServer({ port, enabled: true, accessToken })
    const approveFileWrite = vi.fn(async () => false)
    server.approveFileWrite = approveFileWrite
    server.getWorkspaceRoot = () => workspace
    await server.start()

    try {
      const result = await callTool(port, accessToken, 'write_file', {
        path: 'new/nested/file.txt',
        content: 'unapproved contents'
      })

      expect(result.error.message).toBe('File write was denied by the user')
      expect(approveFileWrite).toHaveBeenCalledWith(
        path.join(workspace, 'new', 'nested', 'file.txt'),
        'unapproved contents'
      )
      expect(fs.existsSync(path.join(workspace, 'new'))).toBe(false)
    } finally {
      await server.stop()
    }
  })

  it('writes the file only after write approval', async () => {
    const port = await getAvailablePort()
    const accessToken = 'test-token'
    const workspace = createTemporaryDirectory()
    const server = new McpHostServer({ port, enabled: true, accessToken })
    const approveFileWrite = vi.fn(async () => true)
    server.approveFileWrite = approveFileWrite
    server.getWorkspaceRoot = () => workspace
    await server.start()

    try {
      const result = await callTool(port, accessToken, 'write_file', {
        path: 'new/file.txt',
        content: 'approved contents'
      })

      expect(result.result.content[0].text).toBe('File written: new/file.txt')
      expect(approveFileWrite).toHaveBeenCalledWith(
        path.join(workspace, 'new', 'file.txt'),
        'approved contents'
      )
      expect(fs.readFileSync(path.join(workspace, 'new', 'file.txt'), 'utf-8')).toBe('approved contents')
    } finally {
      await server.stop()
    }
  })

  it('asks for approval and does not run a command when approval is denied', async () => {
    const port = await getAvailablePort()
    const accessToken = 'test-token'
    const server = new McpHostServer({ port, enabled: true, accessToken })
    const approveCommand = vi.fn(async () => false)
    const workspace = createTemporaryDirectory()
    server.approveCommand = approveCommand
    server.getWorkspaceRoot = () => workspace
    await server.start()

    let stream: http.IncomingMessage | undefined
    try {
      const sse = await request(port, '/sse', { Authorization: `Bearer ${accessToken}` })
      stream = sse.response
      expect(stream).toBeDefined()

      let initialData = ''
      const endpoint = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('MCP endpoint event timed out')), 2000)
        stream?.on('data', chunk => {
          initialData += chunk.toString()
          const match = initialData.match(/event: endpoint\ndata: ([^\r\n]+)/)
          if (match) {
            clearTimeout(timeout)
            resolve(match[1])
          }
        })
      })

      const commandResult = new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('MCP tool response timed out')), 2000)
        stream?.on('data', chunk => {
          const data = chunk.toString()
          if (data.includes('event: message')) {
            clearTimeout(timeout)
            resolve(data)
          }
        })
      })

      const body = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'run_command', arguments: { command: 'echo should-not-run' } }
      })
      const postResult = await request(port, endpoint, {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }, 'POST', body)

      expect(postResult.status).toBe(202)
      expect(await commandResult).toContain('Command execution was denied by the user')
      expect(approveCommand).toHaveBeenCalledWith('echo should-not-run')
    } finally {
      stream?.destroy()
      await server.stop()
    }
  })
})
