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
