/**
 * File and command actions offered to the model as native tools. A call to one of them is turned
 * into the same action block the model could have written as text (```write:path and so on), so
 * cards, approvals, Keep and Undo, and the Plan and Ask rules all work the same for both.
 */
export const NATIVE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Create a file in the project, or replace it completely, with the full content given.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path relative to the project root, for example src/app.py' },
          content: { type: 'string', description: 'The complete content of the file' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'replace_in_file',
      description: 'Change part of an existing file: the exact old text is replaced by the new text.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path relative to the project root' },
          old_text: { type: 'string', description: 'Exact lines to remove, as they are in the file now' },
          new_text: { type: 'string', description: 'Lines to put in their place' },
        },
        required: ['path', 'old_text', 'new_text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description: 'Run one shell command in the project folder. Wait for the result before the next command.',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string', description: 'The command to run' } },
        required: ['command'],
      },
    },
  },
]

export const NATIVE_TOOL_NAMES = new Set(NATIVE_TOOLS.map(t => t.function.name))

/** A fence longer than any run of backticks in the content, so the content can hold ``` lines */
export function fenceFor(content: string): string {
  const longest = (content.match(/`+/g) ?? []).reduce((max, run) => Math.max(max, run.length), 0)
  return '`'.repeat(Math.max(3, longest + 1))
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** The action block equivalent to a native call, or null when the call is unusable */
export function nativeCallToBlock(name: string, args: Record<string, unknown>): string | null {
  if (name === 'run_command') {
    const command = text(args.command).trim()
    return command ? `\`\`\`execute\n${command}\n\`\`\`` : null
  }
  const path = text(args.path).trim()
  if (!path) return null
  if (name === 'write_file') {
    if (typeof args.content !== 'string') return null
    const body = args.content.endsWith('\n') || args.content === '' ? args.content : args.content + '\n'
    const fence = fenceFor(body)
    return `${fence}write:${path}\n${body}${fence}`
  }
  if (name === 'replace_in_file') {
    if (typeof args.old_text !== 'string' || typeof args.new_text !== 'string') return null
    const body = `<<<<\n${args.old_text.replace(/\n$/, '')}\n====\n${args.new_text.replace(/\n$/, '')}\n>>>>\n`
    const fence = fenceFor(body)
    return `${fence}replace:${path}\n${body}${fence}`
  }
  return null
}

/** Paths that leave the project folder are refused */
export const escapesProject = (path: string) => /(^|[\\/])\.\.([\\/]|$)/.test(path)
