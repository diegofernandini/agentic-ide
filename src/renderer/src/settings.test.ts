import { describe, it, expect } from 'vitest'
import { parseIterations, parseAllowedCommands, DEFAULT_MAX_AGENT_ITERATIONS } from './settings'

describe('parseIterations', () => {
  it('accepts whole numbers from 1 to 100', () => {
    expect(parseIterations('1')).toBe(1)
    expect(parseIterations('100')).toBe(100)
  })
  it('falls back to the default for anything else', () => {
    for (const raw of [null, '', '0', '101', '2.5', 'abc', '-3']) expect(parseIterations(raw)).toBe(DEFAULT_MAX_AGENT_ITERATIONS)
  })
})

describe('parseAllowedCommands', () => {
  it('reads a list of strings', () => {
    expect(parseAllowedCommands('["npm test","ls"]')).toEqual(['npm test', 'ls'])
  })
  it('ignores bad data', () => {
    expect(parseAllowedCommands(null)).toEqual([])
    expect(parseAllowedCommands('not json')).toEqual([])
    expect(parseAllowedCommands('{"a":1}')).toEqual([])
    expect(parseAllowedCommands('["ok",3,null]')).toEqual(['ok'])
  })
})
