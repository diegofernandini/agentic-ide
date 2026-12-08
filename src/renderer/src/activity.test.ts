import { describe, it, expect } from 'vitest'
import { activityMessages, prettyToolName } from './activity'

describe('activityMessages', () => {
  it('has lines for every kind', () => {
    for (const kind of ['waiting', 'command', 'tool', 'writes', 'between'] as const) {
      expect(activityMessages(kind, 'x').length).toBeGreaterThan(0)
    }
  })
  it('names the command being run and shortens a long one', () => {
    expect(activityMessages('command', 'npm test')[0]).toBe('Ejecutando npm test…')
    expect(activityMessages('command', 'a'.repeat(200))[0].length).toBeLessThan(80)
  })
  it('works without detail', () => {
    expect(activityMessages('command')[0]).toBe('Ejecutando el comando…')
    expect(activityMessages('tool')[0]).toBe('Llamando a una herramienta…')
  })
})

describe('prettyToolName', () => {
  it('splits MCP names into server and tool', () => {
    expect(prettyToolName('mcp__figma__get_design')).toBe('figma · get_design')
    expect(prettyToolName('read_file')).toBe('read_file')
  })
})
