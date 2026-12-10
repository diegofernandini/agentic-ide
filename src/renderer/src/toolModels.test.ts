import { describe, it, expect } from 'vitest'
import { agentCandidates } from './toolModels'

const c = (tools: boolean) => ({ tools, thinking: false })
describe('agentCandidates', () => {
  it('keeps only tool-capable models when there are some', () => {
    expect(agentCandidates(['a', 'b', 'c'], { a: c(false), b: c(true), c: c(true) })).toEqual(['b', 'c'])
  })
  it('keeps everything when none can use tools or nothing is known', () => {
    expect(agentCandidates(['a', 'b'], { a: c(false), b: c(false) })).toEqual(['a', 'b'])
    expect(agentCandidates(['a', 'b'], {})).toEqual(['a', 'b'])
  })
})
