import { useEffect, useRef } from 'react'
import { shouldReduceMotion } from '../settings'

const CELL = 6        // grid size in px
const HEIGHT = 340    // matches the area the old dot texture covered
const STEP_MS = 90    // the pattern moves in small steps, like a digital readout

// Cheap smooth noise: hashed lattice values, interpolated
function hash(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/**
 * A field of small square cells that light up along drifting contours, a few of them
 * in the accent color. It sits behind the composer and fades out towards the top.
 */
export default function DotField() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let reduced = shouldReduceMotion()
    let width = 0
    let colors = { dim: '#c0c0c8', bright: '#ff6b4a', light: false }
    let timer = 0

    const readColors = () => {
      const css = getComputedStyle(document.documentElement)
      colors = {
        dim: css.getPropertyValue('--muted').trim() || colors.dim,
        bright: css.getPropertyValue('--accent').trim() || colors.bright,
        light: document.documentElement.dataset.theme === 'light',
      }
    }

    const draw = (time: number) => {
      const t = time / 1000
      const dpr = window.devicePixelRatio || 1
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, HEIGHT)
      const cols = Math.ceil(width / CELL)
      const rows = Math.ceil(HEIGHT / CELL)
      const strength = colors.light ? 0.7 : 1
      for (let r = 0; r < rows; r++) {
        // stronger towards the bottom
        const depth = Math.pow((r + 1) / rows, 0.9)
        for (let c = 0; c < cols; c++) {
          // two drifting layers; thin ridges where either crosses its midline give the contour look
          const n1 = noise(c * 0.085 + t * 0.9, r * 0.11 - t * 0.3)
          const n2 = noise(c * 0.16 - t * 0.55 + 40, r * 0.2 + t * 0.45)
          const ridge = Math.max(1 - Math.abs(n1 * 2 - 1) * 5.5, (1 - Math.abs(n2 * 2 - 1) * 7) * 0.8)
          const v = ridge * depth
          if (v < 0.12) continue
          // per-cell flicker, stepped with the clock
          const flick = hash(c + Math.floor(t * 9), r)
          const x = c * CELL, y = r * CELL
          if (v > 0.45 && flick > 0.3) {
            ctx.globalAlpha = Math.min(1, v + 0.2) * strength
            ctx.fillStyle = colors.bright
            ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2)
            // a tiny notch, so the cells read as small glyphs
            ctx.globalAlpha = 0.55 * strength
            ctx.fillStyle = colors.light ? '#ffffff' : '#141416'
            ctx.fillRect(x + 2, y + 2, 1.5, 1.5)
          } else {
            const size = v > 0.35 ? 2.5 : 1.5
            ctx.globalAlpha = Math.min(0.7, v * 0.9 + flick * 0.15) * 0.8 * strength
            ctx.fillStyle = colors.dim
            ctx.fillRect(x + (CELL - size) / 2, y + (CELL - size) / 2, size, size)
          }
        }
      }
      ctx.globalAlpha = 1
    }

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      width = canvas.clientWidth
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.round(HEIGHT * dpr)
      draw(performance.now())
    }

    const start = () => {
      window.clearInterval(timer)
      reduced = shouldReduceMotion()
      if (reduced || document.hidden) return
      timer = window.setInterval(() => draw(performance.now()), STEP_MS)
    }

    const onMotionPreference = () => {
      start()
      if (reduced) draw(performance.now())
    }

    readColors()
    resize()
    start()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    const onTheme = () => { readColors(); draw(performance.now()) }
    window.addEventListener('themechange', onTheme)
    document.addEventListener('visibilitychange', start)
    motionQuery?.addEventListener('change', onMotionPreference)
    window.addEventListener('motionpreferencechange', onMotionPreference)
    return () => {
      window.clearInterval(timer)
      observer.disconnect()
      window.removeEventListener('themechange', onTheme)
      document.removeEventListener('visibilitychange', start)
      motionQuery?.removeEventListener('change', onMotionPreference)
      window.removeEventListener('motionpreferencechange', onMotionPreference)
    }
  }, [])

  return <canvas ref={ref} className="dot-field" aria-hidden="true" />
}
