import React from 'react'

interface Props {
  label: string
  direction: 'x' | 'y'
  /** true when dragging towards smaller coordinates grows the panel */
  invert?: boolean
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  onReset: () => void
  onCollapse: () => void
}

const COLLAPSE_SLACK = 60

export default function Resizer({ label, direction, invert, value, min, max, onChange, onReset, onCollapse }: Props) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v))

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    const el = e.currentTarget
    const origin = direction === 'x' ? e.clientX : e.clientY
    const start = value
    el.setPointerCapture(e.pointerId)

    const stop = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', stop)
      el.removeEventListener('pointercancel', stop)
    }
    const move = (ev: PointerEvent) => {
      const delta = (direction === 'x' ? ev.clientX : ev.clientY) - origin
      const next = start + (invert ? -delta : delta)
      if (next < min - COLLAPSE_SLACK) {
        stop()
        onCollapse()
        return
      }
      onChange(clamp(next))
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', stop)
    el.addEventListener('pointercancel', stop)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const grow = direction === 'x' ? 'ArrowRight' : 'ArrowDown'
    const shrink = direction === 'x' ? 'ArrowLeft' : 'ArrowUp'
    if (e.key !== grow && e.key !== shrink) return
    e.preventDefault()
    const step = (e.key === grow ? 10 : -10) * (invert ? -1 : 1)
    onChange(clamp(value + step))
  }

  return (
    <div
      className={`resizer resizer--${direction}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={direction === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={Math.round(max)}
      onPointerDown={startDrag}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  )
}
