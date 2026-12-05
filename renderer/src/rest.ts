import { useEffect, useRef } from 'react'

/** how long the window goes untouched before looping effects rest */
const REST_MS = 8000

/**
 * Marks `ref`'s element `data-rest` once nobody has touched the window (pointer, keys, wheel) for a few seconds, and
 * clears it at the next touch or `wake()` (call it when the element shows something new). CSS stops the element's
 * looping effects under `[data-rest]`, so nothing animates while nobody is about. The mark is written directly, so
 * resting and waking redraw nothing.
 */
export function useRest(ref: React.RefObject<HTMLElement | null>): () => void {
  const wake = useRef<() => void>(() => {})
  useEffect(() => {
    let last = performance.now()
    let timer = 0
    const check = (): void => {
      const left = REST_MS - (performance.now() - last)
      if (left > 0) return void (timer = window.setTimeout(check, left))
      timer = 0
      ref.current?.setAttribute('data-rest', '')
    }
    const touch = (): void => {
      last = performance.now()
      if (ref.current?.hasAttribute('data-rest')) ref.current.removeAttribute('data-rest')
      if (!timer) timer = window.setTimeout(check, REST_MS)
    }
    wake.current = touch
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const
    for (const e of events) window.addEventListener(e, touch, { passive: true, capture: true })
    touch()
    return () => {
      for (const e of events) window.removeEventListener(e, touch, { capture: true })
      window.clearTimeout(timer)
      wake.current = () => {}
    }
  }, [ref])
  return () => wake.current()
}
