/**
 * Text spinners made of Braille dot characters (U+2800 to U+28FF): each frame is a short string
 * of cells, and each cell holds up to 8 dots in 2 columns by 4 rows.
 */
export type SpinnerId = 'wave' | 'snake' | 'scan' | 'helix' | 'rain' | 'sparkle' | 'braille' | 'breathe'

export const SPINNERS: { id: SpinnerId; label: string; interval: number }[] = [
  { id: 'wave', label: 'Wave', interval: 90 },
  { id: 'snake', label: 'Snake', interval: 80 },
  { id: 'scan', label: 'Scan', interval: 70 },
  { id: 'helix', label: 'Helix', interval: 90 },
  { id: 'rain', label: 'Rain', interval: 90 },
  { id: 'sparkle', label: 'Sparkle', interval: 110 },
  { id: 'braille', label: 'Braille', interval: 80 },
  { id: 'breathe', label: 'Breathe', interval: 110 },
]

const BASE = 0x2800
const DOT = [0, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80] // dot number (1 to 8) → bit
const LEFT = [DOT[7], DOT[3], DOT[2], DOT[1]]  // bottom to top
const RIGHT = [DOT[8], DOT[6], DOT[5], DOT[4]] // bottom to top
const WIDTH = 6

const glyph = (mask: number) => String.fromCharCode(BASE + mask)
const column = (side: number[], height: number) => side.slice(0, Math.max(0, Math.min(4, height))).reduce((m, b) => m | b, 0)
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const hash = (a: number, b: number, c: number) => {
  const n = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453
  return n - Math.floor(n)
}

/** Builds a string of WIDTH cells from a function that says which dot is lit: (half-column, row from top) */
function build(lit: (x: number, row: number) => boolean): string {
  let out = ''
  for (let cell = 0; cell < WIDTH; cell++) {
    let mask = 0
    for (let row = 0; row < 4; row++) {
      if (lit(cell * 2, row)) mask |= LEFT[3 - row]
      if (lit(cell * 2 + 1, row)) mask |= RIGHT[3 - row]
    }
    out += glyph(mask)
  }
  return out
}

export function spinnerFrames(id: SpinnerId): string[] {
  switch (id) {
    case 'braille':
      return ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
    case 'wave':
      return Array.from({ length: 16 }, (_, f) => {
        let out = ''
        for (let i = 0; i < WIDTH; i++) {
          const h = (x: number) => clamp(Math.round(2 + 1.6 * Math.sin(x * 0.7 - (f * Math.PI) / 8)), 0, 4)
          out += glyph(column(LEFT, h(i * 2)) | column(RIGHT, h(i * 2 + 1)))
        }
        return out
      })
    case 'scan': {
      const total = WIDTH * 2
      const order = [...Array.from({ length: total }, (_, i) => i), ...Array.from({ length: total - 2 }, (_, i) => total - 2 - i)]
      return order.map(col => build(x => x === col))
    }
    case 'helix':
      return Array.from({ length: 12 }, (_, f) =>
        build((x, row) => {
          const a = clamp(Math.round(1.5 + 1.5 * Math.sin(x * 0.8 - f * 0.55)), 0, 3)
          return row === a || row === 3 - a
        }))
    case 'rain':
      return Array.from({ length: 12 }, (_, f) =>
        build((x, row) => {
          const y = (f + ((x * 5) % 7)) % 8
          return y < 4 && row === y
        }))
    case 'sparkle':
      return Array.from({ length: 12 }, (_, f) => build((x, row) => hash(x, row, f) > 0.62))
    case 'snake': {
      const path = [1, 2, 3, 7, 8, 6, 5, 4]
      return Array.from({ length: 8 }, (_, f) => {
        let out = ''
        for (let cell = 0; cell < 3; cell++) {
          let mask = 0
          for (let k = 0; k < 3; k++) mask |= DOT[path[(f + cell * 2 + k) % 8]]
          out += glyph(mask)
        }
        return out
      })
    }
    case 'breathe': {
      const fill = [4, 5, 1, 2, 6, 3, 8, 7]
      const up = Array.from({ length: 8 }, (_, n) => n + 1)
      const levels = [...up, ...up.slice(1, -1).reverse()]
      return levels.map(n => glyph(fill.slice(0, n).reduce((m, d) => m | DOT[d], 0)).repeat(3))
    }
  }
}
