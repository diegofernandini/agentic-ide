/**
 * Code blocks a model wrote as plain markdown, with no file action around them. They are offered
 * to the user as "save as a file" with a suggested path, so a long reply is not generated again.
 */
export interface OrphanBlock {
  lang: string
  content: string
  suggestedPath: string
}

const EXT_BY_LANG: Record<string, string> = {
  python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', tsx: 'tsx', jsx: 'jsx',
  json: 'json', html: 'html', css: 'css', bash: 'sh', sh: 'sh', shell: 'sh', markdown: 'md', md: 'md',
  yaml: 'yml', yml: 'yml', rust: 'rs', go: 'go', java: 'java', c: 'c', cpp: 'cpp', sql: 'sql', toml: 'toml',
}
const KNOWN_EXT = new Set([...Object.values(EXT_BY_LANG), 'txt', 'cs', 'rb', 'php', 'swift', 'kt', 'env', 'xml', 'ini'])
const FILE_RE = /[\w][\w./\\-]*\.([A-Za-z0-9]{1,5})\b/g

function lastFileName(text: string): string | null {
  let found: string | null = null
  for (const m of text.matchAll(FILE_RE)) {
    if (KNOWN_EXT.has(m[1].toLowerCase()) && !/^https?:/.test(m[0]) && !/^\d/.test(m[0])) found = m[0]
  }
  return found
}

export function findOrphanCodeBlocks(text: string): OrphanBlock[] {
  const lines = text.split('\n')
  const out: OrphanBlock[] = []
  let lastEnd = 0
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(/^(`{3,})([\w+#.:/\\-]*)[ \t]*$/)
    if (!open) continue
    let close = -1
    for (let j = i + 1; j < lines.length; j++) {
      const c = lines[j].match(/^(`+)[ \t]*$/)
      if (c && c[1].length >= open[1].length) { close = j; break }
    }
    if (close < 0) break
    const lang = open[2].toLowerCase()
    const body = lines.slice(i + 1, close)
    const before = lines.slice(lastEnd, i).join('\n').slice(-400)
    lastEnd = close + 1
    i = close
    if (body.length < 2 || /^(write|replace|execute)\b/.test(lang)) continue
    if (['text', 'txt', 'console', 'output', 'diff'].includes(lang)) continue
    const firstLine = body[0].replace(/^\s*(#|\/\/|<!--|\/\*|--)\s*/, '').replace(/\s*(-->|\*\/)\s*$/, '')
    const fromComment = /^(?:file(?:name)?:\s*)?[\w./\\-]+\.\w{1,5}$/i.test(firstLine.trim()) ? firstLine.trim().replace(/^file(?:name)?:\s*/i, '') : null
    const ext = EXT_BY_LANG[lang] ?? 'txt'
    out.push({
      lang,
      content: body.join('\n') + '\n',
      suggestedPath: fromComment ?? lastFileName(before) ?? `untitled.${ext}`,
    })
  }
  return out
}
