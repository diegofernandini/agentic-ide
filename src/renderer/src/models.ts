/** Ollama runs models tagged "…:cloud" or "…-cloud" on remote servers. */
export const isCloudModel = (name: string) => /[:-]cloud$/i.test(name)

export function modelLocation(model: string, models: string[]): 'local' | 'cloud' | 'may-use-cloud' {
  if (model === 'auto') return models.some(isCloudModel) ? 'may-use-cloud' : 'local'
  return isCloudModel(model) ? 'cloud' : 'local'
}
