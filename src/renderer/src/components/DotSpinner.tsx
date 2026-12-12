import { useEffect, useMemo, useState } from 'react'
import { SPINNERS, SpinnerId, spinnerFrames } from '../spinners'
import { shouldReduceMotion } from '../settings'

/** A loader made of Braille dot characters. Shows its first frame still when motion is reduced. */
export default function DotSpinner({ id, label }: { id: SpinnerId; label?: string }) {
  const frames = useMemo(() => spinnerFrames(id), [id])
  const interval = SPINNERS.find(s => s.id === id)?.interval ?? 90
  const [index, setIndex] = useState(0)

  useEffect(() => {
    setIndex(0)
    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let timer: number | undefined

    const start = () => {
      window.clearInterval(timer)
      if (shouldReduceMotion()) return
      timer = window.setInterval(() => setIndex(i => (i + 1) % frames.length), interval)
    }

    const onMotionPreference = () => {
      setIndex(0)
      start()
    }

    start()
    motionQuery?.addEventListener('change', onMotionPreference)
    window.addEventListener('motionpreferencechange', onMotionPreference)
    return () => {
      window.clearInterval(timer)
      motionQuery?.removeEventListener('change', onMotionPreference)
      window.removeEventListener('motionpreferencechange', onMotionPreference)
    }
  }, [frames, interval])

  return (
    <span className="dot-spinner" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {frames[index % frames.length]}
    </span>
  )
}
