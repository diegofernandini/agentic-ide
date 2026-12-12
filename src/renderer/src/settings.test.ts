import { describe, it, expect, vi } from 'vitest'
import { parseIterations, parseAllowedCommands, parseMotionPreference, shouldReduceMotion, writeSetting, DEFAULT_MAX_AGENT_ITERATIONS } from './settings'

describe('parseMotionPreference', () => {
  it('accepts supported preferences and defaults invalid values to system', () => {
    expect(parseMotionPreference('on')).toBe('on')
    expect(parseMotionPreference('reduced')).toBe('reduced')
    expect(parseMotionPreference('system')).toBe('system')
    expect(parseMotionPreference(null)).toBe('system')
    expect(parseMotionPreference('invalid')).toBe('system')
  })

  it('lets Always on override the system reduced-motion preference', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    try {
      localStorage.removeItem('motionPreference')
      expect(shouldReduceMotion()).toBe(true)
      writeSetting('motionPreference', 'on')
      expect(shouldReduceMotion()).toBe(false)
      expect(document.documentElement.dataset.motionPreference).toBe('on')
    } finally {
      vi.unstubAllGlobals()
      localStorage.removeItem('motionPreference')
      delete document.documentElement.dataset.motionPreference
    }
  })
})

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
