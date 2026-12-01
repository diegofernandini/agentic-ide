import { afterEach, describe, expect, it } from 'vitest'
import * as fs from 'fs'
import * as http from 'http'
import * as os from 'os'
import * as path from 'path'
import { A2AClient, A2AManager, A2AServer } from './a2a'

const temporaryDirectories: string[] = []

function createTemporaryDirectory(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-ide-a2a-'))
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
  method = 'GET'
): Promise<{ status: number; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: requestPath, method, headers }, res => {
      res.resume()
      res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers }))
    })
    req.once('error', reject)
    req.end()
  })
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

describe('A2A server security', () => {
  it('creates a disabled server with a persisted generated bearer token by default', () => {
    const dataDir = createTemporaryDirectory()
    const manager = new A2AManager(dataDir)

    expect(manager.config.enabled).toBe(false)
    expect(manager.config.accessToken).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.parse(fs.readFileSync(path.join(dataDir, 'a2a-config.json'), 'utf-8')).accessToken)
      .toBe(manager.config.accessToken)
  })

  it('disables legacy configurations that were enabled without a token', () => {
    const dataDir = createTemporaryDirectory()
    fs.writeFileSync(path.join(dataDir, 'a2a-config.json'), JSON.stringify({
      enabled: true
    }))

    const manager = new A2AManager(dataDir)

    expect(manager.config.enabled).toBe(false)
    expect(manager.config.accessToken).toMatch(/^[a-f0-9]{64}$/)
  })

  it('starts the server when it is explicitly enabled in the dashboard config', async () => {
    const manager = new A2AManager(createTemporaryDirectory())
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

  it('requires a bearer token and rejects cross-origin requests', async () => {
    const port = await getAvailablePort()
    const accessToken = 'test-token'
    const server = new A2AServer({
      port,
      enabled: true,
      accessToken,
      defaultModel: 'llama3.1:latest',
      skillModelMap: {},
      remoteAgents: []
    }, createTemporaryDirectory())
    await server.start()

    try {
      expect((await request(port, '/.well-known/agent.json')).status).toBe(401)
      expect((await request(port, '/a2a', {
        Authorization: `Bearer ${accessToken}`,
        Origin: 'https://untrusted.example'
      }, 'POST')).status).toBe(403)
      expect((await request(port, '/a2a', {}, 'OPTIONS')).status).toBe(403)

      const authorized = await request(port, '/.well-known/agent.json', {
        Authorization: `Bearer ${accessToken}`
      })
      expect(authorized.status).toBe(200)
      expect(authorized.headers['access-control-allow-origin']).toBeUndefined()
    } finally {
      await server.stop()
    }
  })
})

describe('A2A client authentication', () => {
  it('sends the remote agent token during discovery and JSON-RPC requests', async () => {
    const receivedAuthorization: string[] = []
    const remoteServer = http.createServer((req, res) => {
      receivedAuthorization.push(String(req.headers.authorization || ''))
      res.setHeader('Content-Type', 'application/json')
      if (req.method === 'GET') {
        res.end(JSON.stringify({ name: 'remote-agent' }))
        return
      }
      req.resume()
      req.on('end', () => res.end(JSON.stringify({
        jsonrpc: '2.0',
        result: {
          id: 'remote-task',
          status: { state: 'completed', timestamp: new Date().toISOString() }
        }
      })))
    })
    await new Promise<void>(resolve => remoteServer.listen(0, '127.0.0.1', resolve))
    const address = remoteServer.address()
    if (!address || typeof address === 'string') throw new Error('Could not determine remote server port')

    try {
      const client = new A2AClient({
        port: 3100,
        defaultModel: 'llama3.1:latest',
        skillModelMap: {},
        remoteAgents: [],
        enabled: false,
        accessToken: 'local-token'
      })
      const baseUrl = `http://127.0.0.1:${address.port}`

      await client.discoverAgent(baseUrl, 'remote-token')
      await client.sendTask(baseUrl, 'hello', 'remote-token')

      expect(receivedAuthorization).toEqual([
        'Bearer remote-token',
        'Bearer remote-token'
      ])
    } finally {
      await new Promise<void>((resolve, reject) => {
        remoteServer.close(error => error ? reject(error) : resolve())
      })
    }
  })
})
