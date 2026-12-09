import { describe, it, expect } from 'vitest'
import { createThinkFilter } from './thinkFilter'

const run = (chunks: string[]) => {
  const f = createThinkFilter()
  return chunks.map(c => f.push(c)).join('') + f.flush()
}

describe('createThinkFilter', () => {
  it('passes text without tags through', () => {
    expect(run(['Hola ', 'mundo'])).toBe('Hola mundo')
  })
  it('removes a think block in one chunk', () => {
    expect(run(['<think>razono</think>\nRespuesta'])).toBe('Respuesta')
  })
  it('removes a think block split across chunks and tag boundaries', () => {
    expect(run(['<thi', 'nk>razo', 'no</th', 'ink>', 'Listo'])).toBe('Listo')
  })
  it('ignores a write block mentioned while thinking', () => {
    expect(run(['<think>quizá ```write:x.py\nmalo\n```</think>Hecho'])).toBe('Hecho')
  })
  it('keeps text before and after', () => {
    expect(run(['A <think>x</think> B'])).toBe('A  B')
  })
  it('keeps a lone < that is not a tag', () => {
    expect(run(['si a <', ' b'])).toBe('si a < b')
  })
  it('drops an unfinished think block at the end', () => {
    expect(run(['Antes <think>sin cerrar'])).toBe('Antes ')
  })
})
