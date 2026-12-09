import { describe, it, expect } from 'vitest'
import { nativeCallToBlock, fenceFor, escapesProject, NATIVE_TOOL_NAMES } from './nativeActions'
import { findActionBlocks } from './actionBlocks'

describe('nativeCallToBlock', () => {
  it('turns write_file into a write block that the scanner reads back whole', () => {
    const content = "def f(line):\n    return line.startswith('```')\n"
    const block = nativeCallToBlock('write_file', { path: 'src/a.py', content })!
    const [found] = findActionBlocks(block, { final: true })
    expect(found.type).toBe('write')
    expect(found.rawPath).toBe('src/a.py')
    expect(found.content).toBe(content)
  })

  it('keeps a markdown file with fenced examples intact', () => {
    const content = '# Plan\n\n```python\nprint(1)\n```\n\nEnd\n'
    const [found] = findActionBlocks(nativeCallToBlock('write_file', { path: 'plans/PLAN.md', content })!, { final: true })
    expect(found.content).toBe(content)
  })

  it('adds a final newline when the content lacks one', () => {
    const [found] = findActionBlocks(nativeCallToBlock('write_file', { path: 'a.txt', content: 'hi' })!, { final: true })
    expect(found.content).toBe('hi\n')
  })

  it('turns replace_in_file into the replace format', () => {
    const block = nativeCallToBlock('replace_in_file', { path: 'a.ts', old_text: 'const a = 1', new_text: 'const a = 2' })!
    const [found] = findActionBlocks(block, { final: true })
    expect(found.type).toBe('replace')
    expect(found.content).toBe('<<<<\nconst a = 1\n====\nconst a = 2\n>>>>\n')
  })

  it('turns run_command into an execute block', () => {
    const [found] = findActionBlocks(nativeCallToBlock('run_command', { command: ' npm test ' })!, { final: true })
    expect(found.type).toBe('execute')
    expect(found.content.trim()).toBe('npm test')
  })

  it('rejects calls with missing arguments', () => {
    expect(nativeCallToBlock('write_file', { path: 'a.ts' })).toBeNull()
    expect(nativeCallToBlock('write_file', { content: 'x' })).toBeNull()
    expect(nativeCallToBlock('run_command', { command: '  ' })).toBeNull()
    expect(nativeCallToBlock('unknown', { path: 'a' })).toBeNull()
  })

  it('knows its tool names', () => {
    expect([...NATIVE_TOOL_NAMES].sort()).toEqual(['replace_in_file', 'run_command', 'write_file'])
  })
})

describe('fenceFor', () => {
  it('is longer than any backtick run in the content', () => {
    expect(fenceFor('plain')).toBe('```')
    expect(fenceFor('a ``` b')).toBe('````')
    expect(fenceFor('x `````` y')).toBe('```````')
  })
})

describe('escapesProject', () => {
  it('flags parent folders', () => {
    expect(escapesProject('../x')).toBe(true)
    expect(escapesProject('a/../../x')).toBe(true)
    expect(escapesProject('a\\..\\x')).toBe(true)
    expect(escapesProject('src/a..b/x.ts')).toBe(false)
    expect(escapesProject('src/app.ts')).toBe(false)
  })
})
