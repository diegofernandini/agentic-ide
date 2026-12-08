import { describe, it, expect } from 'vitest'
import { findActionBlocks } from './actionBlocks'

describe('findActionBlocks', () => {
  it('reads a simple write block', () => {
    const [b] = findActionBlocks('Hi\n```write:src/a.ts\nconst a = 1\n```\nDone', { final: true })
    expect(b.type).toBe('write')
    expect(b.rawPath).toBe('src/a.ts')
    expect(b.content).toBe('const a = 1\n')
  })

  it('does not end at a ``` inside a line of code', () => {
    const code = "def f(line):\n    if line.startswith('```'):\n        return True\n    return False\n"
    const text = '```write:build.py\n' + code + '```\nok'
    const blocks = findActionBlocks(text, { final: true })
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toBe(code)
  })

  it('keeps fenced examples inside a markdown file', () => {
    const md = '# Plan\n\n```python\nprint(1)\n```\n\nMore text\n'
    const text = '```write:plans/PLAN.md\n' + md + '```\nDone'
    const blocks = findActionBlocks(text, { final: true })
    expect(blocks).toHaveLength(1)
    expect(blocks[0].content).toBe(md)
  })

  it('supports a longer outer fence', () => {
    const inner = 'a\n```js\nx\n```\nb\n'
    const blocks = findActionBlocks('````write:r.md\n' + inner + '````\n', { final: true })
    expect(blocks[0].content).toBe(inner)
  })

  it('accepts a language label before write:', () => {
    const [b] = findActionBlocks('```python\nwrite:src/x.py\nx = 1\n```\n', { final: true })
    expect(b.type).toBe('write')
    expect(b.rawPath).toBe('src/x.py')
  })

  it('reads several blocks in order', () => {
    const text = '```write:a.ts\n1\n```\ntext\n```replace:b.ts\n<<<<\na\n====\nb\n>>>>\n```\n```execute\nnpm test\n```\n'
    expect(findActionBlocks(text, { final: true }).map(b => b.type)).toEqual(['write', 'replace', 'execute'])
  })

  it('waits for the closing fence while text is still arriving', () => {
    expect(findActionBlocks('```write:a.ts\nconst a = 1\n', {})).toHaveLength(0)
    // a bare fence at the very end may be the start of an inner "```python"
    expect(findActionBlocks('```write:a.ts\nconst a = 1\n```', {})).toHaveLength(0)
    expect(findActionBlocks('```write:a.ts\nconst a = 1\n```', { final: true })).toHaveLength(1)
    expect(findActionBlocks('```write:a.ts\nconst a = 1\n```\n', {})).toHaveLength(1)
  })

  it('in the final pass accepts a closing fence at the end of a line of code', () => {
    const [b] = findActionBlocks('```write:a.ts\nconst a = 1```\nDone', { final: true })
    expect(b.content).toBe('const a = 1')
  })

  it('continues from a given position without repeating blocks', () => {
    const text = '```write:a.ts\n1\n```\n```write:b.ts\n2\n```\n'
    const first = findActionBlocks(text, {})
    expect(first).toHaveLength(2)
    expect(findActionBlocks(text, { from: first[0].end })).toHaveLength(1)
  })

  it('ignores ordinary code blocks', () => {
    expect(findActionBlocks('```python\nprint(1)\n```\n', { final: true })).toHaveLength(0)
  })
})
