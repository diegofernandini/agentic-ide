/**
 * Removes <think>…</think> reasoning from streamed text. Tags can be split across chunks,
 * so a possible start of a tag is held back until the next chunk shows what it is.
 */
const OPEN = '<think>'
const CLOSE = '</think>'

export interface ThinkFilter {
  /** Visible text for this chunk */
  push(chunk: string): string
  /** Visible text still held back, once the stream is over */
  flush(): string
}

export function createThinkFilter(): ThinkFilter {
  let inThink = false
  let held = ''

  // Longest ending of `text` that could still become `tag`
  const partial = (text: string, tag: string) => {
    for (let n = Math.min(tag.length - 1, text.length); n > 0; n--) {
      if (tag.startsWith(text.slice(-n))) return n
    }
    return 0
  }

  return {
    push(chunk: string) {
      let text = held + chunk
      held = ''
      let out = ''
      while (text) {
        if (inThink) {
          const end = text.indexOf(CLOSE)
          if (end < 0) {
            held = text.slice(text.length - partial(text, CLOSE))
            return out
          }
          text = text.slice(end + CLOSE.length).replace(/^\n+/, '')
          inThink = false
        } else {
          const start = text.indexOf(OPEN)
          if (start < 0) {
            const keep = partial(text, OPEN)
            out += text.slice(0, text.length - keep)
            held = text.slice(text.length - keep)
            return out
          }
          out += text.slice(0, start)
          text = text.slice(start + OPEN.length)
          inThink = true
        }
      }
      return out
    },
    flush() {
      const rest = inThink ? '' : held
      held = ''
      return rest
    },
  }
}
