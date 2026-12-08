/**
 * Finds the action blocks in a model reply: ```write:path, ```replace:path and ```execute.
 *
 * The closing fence is a line that holds only backticks. A ``` inside a line of code
 * (for example `if line.startswith('```')`) does not end the block, and neither does a
 * fenced example inside a markdown file, which is tracked as a nested block.
 */
export interface ActionBlock {
  type: 'write' | 'replace' | 'execute'
  /** The text after the colon, as written */
  rawPath: string
  content: string
  start: number
  end: number
}

// Opening fence. A language label before the keyword is tolerated (```python then write:path)
const OPEN_SOURCE = '(`{3,})(?:[\\w+#.-]*[ \\t]*\\n[ \\t]*(?=(?:write|replace|execute):))?(write|replace|execute)(?::\\s*([^\\n]*?))?\\s*\\n'

interface Close { contentEnd: number; end: number }

function findClose(text: string, from: number, ticks: number, final: boolean): Close | null {
  let pos = from
  let depth = 0
  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos)
    const lineEnd = nl < 0 ? text.length : nl
    const line = text.slice(pos, lineEnd).replace(/\r$/, '')
    const bare = /^[ \t]*(`{3,})[ \t]*$/.exec(line)
    if (bare && bare[1].length >= ticks) {
      // While text is still arriving, a bare fence at the very end could be the start of "```python"
      if (nl < 0 && !final) return null
      if (ticks === 3 && depth > 0) depth--
      else return { contentEnd: pos, end: lineEnd }
    } else if (ticks === 3 && /^[ \t]*`{3,}[^`\s][^`]*$/.test(line)) {
      depth++
    }
    if (nl < 0) break
    pos = nl + 1
  }
  return null
}

/**
 * Closed blocks from `from` on. `final` means no more text is coming: a closing fence at the very
 * end counts, and so does one written at the end of a line of code.
 */
export function findActionBlocks(text: string, opts: { from?: number; final?: boolean } = {}): ActionBlock[] {
  const final = opts.final ?? false
  const open = new RegExp(OPEN_SOURCE, 'g')
  open.lastIndex = opts.from ?? 0
  const blocks: ActionBlock[] = []
  let m: RegExpExecArray | null
  while ((m = open.exec(text)) !== null) {
    const contentStart = m.index + m[0].length
    const close = findClose(text, contentStart, m[1].length, final)
    let contentEnd: number
    let end: number
    if (close) {
      contentEnd = close.contentEnd
      end = close.end
    } else if (final) {
      const k = text.indexOf('```', contentStart)
      if (k < 0) break
      contentEnd = k
      end = k + 3
    } else {
      break
    }
    blocks.push({
      type: m[2] as ActionBlock['type'],
      rawPath: m[3] ?? '',
      content: text.slice(contentStart, contentEnd),
      start: m.index,
      end,
    })
    open.lastIndex = end
  }
  return blocks
}
