import { useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'dark' | 'light'
export type Theme = 'dark' | 'light'

const KEY = 'themePreference'
const query = () => window.matchMedia?.('(prefers-color-scheme: light)')

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'dark' || v === 'light') return v
  } catch {}
  return 'system'
}

export function resolveTheme(pref: ThemePreference): Theme {
  if (pref !== 'system') return pref
  return query()?.matches ? 'light' : 'dark'
}

export const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'

/** Sets platform classes on <html> so CSS can adapt the window chrome. */
export function applyPlatform() {
  const info = (window as any).api?.platform as { os: string; material: boolean } | undefined
  const root = document.documentElement
  root.classList.add(`os-${info?.os ?? 'unknown'}`)
  applyBackdrop(readBackdrop())
}

/** 'app' paints a backdrop inside the window; 'desktop' relies on the OS window material. */
export type Backdrop = 'app' | 'desktop'

const BACKDROP_KEY = 'windowBackdrop'
const platformInfo = () => (window as any).api?.platform as { os: string; material: boolean } | undefined

function readBackdrop(): Backdrop {
  try {
    const v = localStorage.getItem(BACKDROP_KEY)
    if (v === 'app' || v === 'desktop') return v
  } catch {}
  // Windows acrylic is not reliably drawn, so only macOS uses the OS material by default
  const info = platformInfo()
  return info?.os === 'darwin' && info.material ? 'desktop' : 'app'
}

function applyBackdrop(backdrop: Backdrop) {
  const root = document.documentElement
  root.classList.toggle('backdrop-app', backdrop === 'app')
  root.classList.toggle('has-material', backdrop === 'app' || !!platformInfo()?.material)
}

/** How much of the window material shows through the panels. */
export type GlassLevel = 'frosted' | 'balanced' | 'clear'
export const GLASS_LEVELS: { id: GlassLevel; label: string; alpha: number }[] = [
  { id: 'frosted', label: 'Frosted', alpha: 0.74 },
  { id: 'balanced', label: 'Balanced', alpha: 0.5 },
  { id: 'clear', label: 'Clear', alpha: 0.3 },
]
const GLASS_KEY = 'glassLevel'

export function useGlass() {
  const [level, setLevel] = useState<GlassLevel>(() => {
    try {
      const v = localStorage.getItem(GLASS_KEY)
      if (GLASS_LEVELS.some(l => l.id === v)) return v as GlassLevel
    } catch {}
    return 'balanced'
  })
  useEffect(() => {
    try { localStorage.setItem(GLASS_KEY, level) } catch {}
    document.documentElement.style.setProperty('--glass-a', String(GLASS_LEVELS.find(l => l.id === level)!.alpha))
  }, [level])
  return [level, setLevel] as const
}

export function useBackdrop() {
  const [backdrop, setBackdrop] = useState<Backdrop>(readBackdrop)
  useEffect(() => {
    try { localStorage.setItem(BACKDROP_KEY, backdrop) } catch {}
    applyBackdrop(backdrop)
  }, [backdrop])
  return [backdrop, setBackdrop, !!platformInfo()?.material] as const
}

export function useThemePreference() {
  const [preference, setPreference] = useState<ThemePreference>(readPreference)
  useEffect(() => {
    const apply = () => {
      const theme = resolveTheme(preference)
      document.documentElement.dataset.theme = theme
      ;(window as any).api?.setTheme?.(preference, theme)
      window.dispatchEvent(new CustomEvent('themechange', { detail: theme }))
    }
    try { localStorage.setItem(KEY, preference) } catch {}
    apply()
    const mq = query()
    mq?.addEventListener('change', apply)
    return () => mq?.removeEventListener('change', apply)
  }, [preference])
  return [preference, setPreference] as const
}

export function useTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(currentTheme)
  useEffect(() => {
    const on = (e: Event) => setTheme((e as CustomEvent<Theme>).detail)
    window.addEventListener('themechange', on)
    setTheme(currentTheme())
    return () => window.removeEventListener('themechange', on)
  }, [])
  return theme
}

export function defineMonacoThemes(monaco: any) {
  const make = (base: 'vs' | 'vs-dark', bg: string, line: string, kw: string, str: string) => ({
    base,
    inherit: true,
    rules: [
      { token: 'keyword', foreground: kw },
      { token: 'string', foreground: str },
    ],
    colors: {
      'editor.background': bg,
      'editorGutter.background': bg,
      'editor.lineHighlightBackground': line,
      'editor.lineHighlightBorder': '#00000000',
      'scrollbarSlider.background': base === 'vs' ? '#00000038' : '#ffffff38',
      'scrollbarSlider.hoverBackground': base === 'vs' ? '#00000066' : '#ffffff66',
      'scrollbarSlider.activeBackground': base === 'vs' ? '#00000080' : '#ffffff80',
      'scrollbar.shadow': '#00000000',
    },
  })
  monaco.editor.defineTheme('glass-dark', make('vs-dark', '#1b1b1e', '#ffffff0a', 'c6a7ff', '9fd6a8'))
  monaco.editor.defineTheme('glass-light', make('vs', '#ffffff', '#0000000a', '6b34c9', '1e6b37'))
}

export function terminalTheme(theme: Theme) {
  const dark = theme === 'dark'
  return {
    background: dark ? '#1b1b1e' : '#ffffff',
    foreground: dark ? '#f1f1f3' : '#151519',
    cursor: dark ? '#f1f1f3' : '#151519',
    selectionBackground: dark ? '#ffffff33' : '#00000026',
    black: '#1b1b1e', brightBlack: '#6e6e78',
    red: dark ? '#ff8a80' : '#b3261e', brightRed: dark ? '#ffa49c' : '#c5342b',
    green: dark ? '#9fd6a8' : '#1e6b37', brightGreen: dark ? '#b8e6bf' : '#257d43',
    yellow: dark ? '#e8cf8a' : '#7a5600', brightYellow: dark ? '#f3dfa6' : '#8a6300',
    blue: dark ? '#8cc4ff' : '#14599c', brightBlue: dark ? '#aed5ff' : '#1a6bb8',
    magenta: dark ? '#c6a7ff' : '#6b34c9', brightMagenta: dark ? '#d8c2ff' : '#7c46da',
    cyan: dark ? '#8fd8de' : '#0b6670', brightCyan: dark ? '#b2e8ec' : '#0e7782',
    white: dark ? '#d8d8de' : '#5a5a63', brightWhite: dark ? '#ffffff' : '#33333a',
  }
}
