/** What the agent is doing while no reply text is being typed: each kind has lines that take turns. */
export type ActivityKind = 'waiting' | 'command' | 'tool' | 'writes' | 'between'

const clip = (text: string, max = 56) => {
  const one = text.replace(/\s+/g, ' ').trim()
  return one.length > max ? one.slice(0, max - 1) + '…' : one
}

/** "mcp__figma__get_design" → "figma · get_design" */
export function prettyToolName(name: string): string {
  const match = name.match(/^mcp__([a-zA-Z0-9_-]+)__(.+)$/)
  return match ? `${match[1]} · ${match[2]}` : name
}

export function activityMessages(kind: ActivityKind, detail = ''): string[] {
  switch (kind) {
    case 'waiting':
      return [
        'Leyendo tu mensaje…',
        'Revisando el contexto del proyecto…',
        'Pensando cómo abordarlo…',
        'Armando un plan…',
        'Escribiendo la respuesta…',
      ]
    case 'command':
      return [
        detail ? `Ejecutando ${clip(detail)}…` : 'Ejecutando el comando…',
        'Esperando el resultado…',
        'Todavía corriendo…',
      ]
    case 'tool':
      return [
        detail ? `Llamando a ${clip(detail)}…` : 'Llamando a una herramienta…',
        'Esperando la respuesta de la herramienta…',
      ]
    case 'writes':
      return ['Preparando los cambios…', 'Revisando los archivos…']
    case 'between':
      return ['Revisando lo que salió…', 'Decidiendo el siguiente paso…', 'Preparando el siguiente paso…']
  }
}
