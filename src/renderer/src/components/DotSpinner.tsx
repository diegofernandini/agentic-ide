import { useEffect, useMemo, useState } from 'react'
import { SPINNERS, SpinnerId, spinnerFrames } from '../spinners'

/** A loader made of Braille dot characters. Shows its first frame still when motion is reduced. */
export default function DotSpinner({ id, label }: { id: SpinnerId; label?: string }) {
  const frames = useMemo(() => spinnerFrames(id), [id])
  const interval = SPINNERS.find(s => s.id === id)?.interval ?? 90
  const [index, setIndex] = useState(0)

  useEffect(() => {
    setIndex(0)
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => setIndex(i => (i + 1) % frames.length), interval)
    return () => window.clearInterval(timer)
  }, [frames, interval])

  return (
    <span className="dot-spinner" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {frames[index % frames.length]}
    </span>
  )
}
