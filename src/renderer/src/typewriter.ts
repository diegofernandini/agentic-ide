import { useEffect, useRef, useState } from 'react'

const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Reveals `text` gradually while `live`. Text that is already complete when it first appears
 * (history, other sessions) is shown at once. If text arrives faster than it is revealed,
 * the reveal speeds up so it never falls far behind.
 */
export function useTypewriter(text: string, live: boolean): string {
  const [shown, setShown] = useState(() => (live && !reducedMotion() ? 0 : text.length))
  const shownRef = useRef(shown)
  shownRef.current = shown
  const textRef = useRef(text)
  textRef.current = text
  const animating = shown < text.length

  useEffect(() => {
    if (!animating) return
    let frame = 0
    let last = performance.now()
    let carry = 0
    const tick = (now: number) => {
      const elapsed = Math.min(now - last, 100)
      last = now
      const backlog = textRef.current.length - shownRef.current
      carry += (elapsed / 1000) * Math.max(90, backlog * 1.5)
      const step = Math.floor(carry)
      if (step > 0) {
        carry -= step
        setShown(s => Math.min(textRef.current.length, s + step))
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [animating])

  let end = Math.min(shown, text.length)
  // Never cut a character in half
  const code = text.charCodeAt(end - 1)
  if (end > 0 && end < text.length && code >= 0xd800 && code <= 0xdbff) end++
  return end >= text.length ? text : text.slice(0, end)
}
