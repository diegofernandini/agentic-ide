import { describe, it, expect } from 'vitest'
import { findOrphanCodeBlocks } from './orphanBlocks'

describe('findOrphanCodeBlocks', () => {
  it('suggests a file name mentioned just before the block', () => {
    const t = 'Create `scripts/generate_doc.py`:\n\n```python\nimport os\nprint(1)\n```\nDone.'
    const [b] = findOrphanCodeBlocks(t)
    expect(b.suggestedPath).toBe('scripts/generate_doc.py')
    expect(b.content).toBe('import os\nprint(1)\n')
  })
  it('keeps ``` inside code that is not on its own line', () => {
    const t = "```python\nif line.startswith('```'):\n    pass\n```\n"
    expect(findOrphanCodeBlocks(t)[0].content).toContain("startswith('```')")
  })
  it('falls back to the language extension', () => {
    expect(findOrphanCodeBlocks('```js\na()\nb()\n```')[0].suggestedPath).toBe('untitled.js')
  })
  it('reads a file name from a first-line comment', () => {
    expect(findOrphanCodeBlocks('```css\n/* styles/app.css */\na{}\nb{}\n```')[0].suggestedPath).toBe('styles/app.css')
  })
  it('skips action blocks, one-liners and output blocks', () => {
    expect(findOrphanCodeBlocks('```write:a.py\nx\ny\n```\n```bash\nnpm i\n```\n```text\na\nb\n```')).toEqual([])
  })
  it('gives each block its own suggestion', () => {
    const r = findOrphanCodeBlocks('a.py:\n```python\n1\n2\n```\nb.py:\n```python\n3\n4\n```')
    expect(r.map(x => x.suggestedPath)).toEqual(['a.py', 'b.py'])
  })
})
