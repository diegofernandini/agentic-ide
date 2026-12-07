import { describe, it, expect } from 'vitest'
import { SPINNERS, spinnerFrames } from './spinners'

describe('spinners', () => {
  for (const { id } of SPINNERS) {
    it(`${id}: frames are Braille only, equal in length and not all the same`, () => {
      const frames = spinnerFrames(id)
      expect(frames.length).toBeGreaterThan(1)
      for (const frame of frames) {
        expect(frame.length).toBeGreaterThan(0)
        expect(frame.length).toBe(frames[0].length)
        for (const ch of frame) {
          const code = ch.charCodeAt(0)
          expect(code).toBeGreaterThanOrEqual(0x2800)
          expect(code).toBeLessThanOrEqual(0x28ff)
        }
      }
      expect(new Set(frames).size).toBeGreaterThan(1)
    })
  }
})
