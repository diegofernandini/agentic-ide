import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { SPINNERS, SpinnerId } from './spinners'

/**
 * Preferences kept in localStorage and shared by every part of the window.
 * Writing one notifies all listeners, so the settings window and the chat stay in step.
 */
const EVENT = 'settingschange'
const MOTION_EVENT = 'motionpreferencechange'
const MOTION_KEY = 'motionPreference'

export type MotionPreference = 'system' | 'on' | 'reduced'

const readRaw = (key: string): string | null => {
  try { return localStorage.getItem(key) } catch { return null }
}

export function writeSetting(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {}
  if (key === MOTION_KEY) {
    applyMotionPreference()
    window.dispatchEvent(new Event(MOTION_EVENT))
  }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(EVENT, callback)
    window.removeEventListener('storage', callback)
  }
}

function useRaw(key: string): string | null {
  return useSyncExternalStore(subscribe, () => readRaw(key), () => null)
}

export function parseMotionPreference(raw: string | null): MotionPreference {
  return raw === 'on' || raw === 'reduced' ? raw : 'system'
}

export function readMotionPreference(): MotionPreference {
  return parseMotionPreference(readRaw(MOTION_KEY))
}

export function applyMotionPreference() {
  document.documentElement.dataset.motionPreference = readMotionPreference()
}

export function shouldReduceMotion(): boolean {
  const preference = readMotionPreference()
  return preference === 'reduced' || (
    preference === 'system' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

export function useMotionPreference() {
  const raw = useRaw(MOTION_KEY)
  const set = useCallback((value: MotionPreference) => writeSetting(MOTION_KEY, value), [])
  return [parseMotionPreference(raw), set] as const
}

// ── Agent ────────────────────────────────────────────────────────────────────
export const DEFAULT_MAX_AGENT_ITERATIONS = 10
export const MAX_AGENT_ITERATIONS = 100

export function parseIterations(raw: string | null): number {
  const value = Number(raw)
  return raw !== null && Number.isInteger(value) && value >= 1 && value <= MAX_AGENT_ITERATIONS
    ? value
    : DEFAULT_MAX_AGENT_ITERATIONS
}

export function parseAllowedCommands(raw: string | null): string[] {
  try {
    const list = JSON.parse(raw ?? '[]')
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string') : []
  } catch {
    return []
  }
}

export function useMaxIterations() {
  const raw = useRaw('maxAgentIterations')
  const set = useCallback((value: number) => {
    if (Number.isInteger(value) && value >= 1 && value <= MAX_AGENT_ITERATIONS) writeSetting('maxAgentIterations', String(value))
  }, [])
  return [parseIterations(raw), set] as const
}

/** MCP tools wait for approval unless this was turned off. */
export function useMcpApproval() {
  const raw = useRaw('requireMcpToolApproval')
  const set = useCallback((value: boolean) => writeSetting('requireMcpToolApproval', String(value)), [])
  return [raw !== 'false', set] as const
}

/** New sessions start on Ask first unless Autopilot was chosen. */
export const readStartsOnAutopilot = () => readRaw('startPermission') === 'autopilot'

export function useStartPermission() {
  const raw = useRaw('startPermission')
  const set = useCallback((value: 'ask' | 'autopilot') => writeSetting('startPermission', value), [])
  return [raw === 'autopilot' ? 'autopilot' : 'ask', set] as const
}

export function useAllowedCommands() {
  const raw = useRaw('alwaysAllowedCommands')
  const list = useMemo(() => parseAllowedCommands(raw), [raw])
  const set = useCallback((next: string[]) => writeSetting('alwaysAllowedCommands', JSON.stringify(next)), [])
  return [list, set] as const
}

export function allowCommand(command: string) {
  const list = parseAllowedCommands(readRaw('alwaysAllowedCommands'))
  if (!list.includes(command)) writeSetting('alwaysAllowedCommands', JSON.stringify([...list, command]))
}

// ── Chat ─────────────────────────────────────────────────────────────────────
export function useTypewriterSetting() {
  const raw = useRaw('typewriter')
  const set = useCallback((value: boolean) => writeSetting('typewriter', value ? 'on' : 'off'), [])
  return [raw !== 'off', set] as const
}

/** A blinking bar under the reply while it is being typed. */
export function useTypingCaretSetting() {
  const raw = useRaw('typingCaret')
  const set = useCallback((value: boolean) => writeSetting('typingCaret', value ? 'on' : 'off'), [])
  return [raw !== 'off', set] as const
}

/** The loader shown while the model is working. */
export function useThinkingStyle() {
  const raw = useRaw('thinkingStyle')
  const id: SpinnerId = SPINNERS.some(s => s.id === raw) ? (raw as SpinnerId) : 'wave'
  const set = useCallback((value: SpinnerId) => writeSetting('thinkingStyle', value), [])
  return [id, set] as const
}

// ── Cloud models ─────────────────────────────────────────────────────────────
const CONSENT_PREFIX = 'cloudConsent:'

/** Projects that were allowed to send data to cloud models. */
export function listCloudConsents(): string[] {
  const projects: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(CONSENT_PREFIX) && localStorage.getItem(key) === 'yes') projects.push(key.slice(CONSENT_PREFIX.length))
    }
  } catch {}
  return projects.sort()
}

export const revokeCloudConsent = (project: string) => writeSetting(CONSENT_PREFIX + project, null)

/** Re-renders when any setting changes, for lists that are read directly. */
export function useSettingsVersion() {
  return useSyncExternalStore(subscribe, () => localStorage.length + ':' + (readRaw('alwaysAllowedCommands') ?? ''), () => '')
}
