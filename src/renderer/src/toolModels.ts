export interface ModelCapabilities { tools: boolean; thinking: boolean; size?: string }

/**
 * Models Auto may choose from when the agent has to change files: the ones that can call tools,
 * when Ollama reports that and at least one qualifies; otherwise all of them.
 */
export function agentCandidates(models: string[], caps: Record<string, ModelCapabilities>): string[] {
  const withTools = models.filter(m => caps[m]?.tools)
  return withTools.length > 0 ? withTools : models
}
