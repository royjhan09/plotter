import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * The small cards that float over a diagram, in diagram units (they move with it) but at their own size at any zoom.
 * The diagram's view is marked `data-dg-view` and its items `data-dg-item`; the cards mark themselves `data-dg-float`.
 */

/**
 * A quick edit (a way's words): it opens at `at`, or above at `above` when there is no room below (never cut off at
 * the edge). Enter or a press anywhere outside keeps it (`onClose(true)`), Esc drops it.
 */
export function EditCard({
  at,
  above,
  k,
  className,
  onClose,
  children
}: {
  at: { x: number; y: number }
  above: number
  k: number
  className: string
  onClose: (keep: boolean) => void
  children: React.ReactNode
}): React.JSX.Element {
  const box = useClickAway(() => onClose(true))
  const up = useRoomBelow(box)
  return (
    <div
      ref={box}
      data-dg-float=""
      className={`flow-editor ${className} ${up ? 'up' : ''}`}
      style={{ left: at.x, top: up ? above : at.y, scale: String(1 / k) }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => (e.key === 'Escape' ? onClose(false) : e.key === 'Enter' && (e.preventDefault(), onClose(true)))}
    >
      {children}
    </div>
  )
}

/** A field that takes the keyboard when it appears, without scrolling the diagram to it (it moves by its camera). */
export function useFocusInPlace(): React.RefObject<HTMLInputElement | null> {
  const ref = useRef<HTMLInputElement | null>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return ref
}

/** Whether a floating card would run past the bottom of the diagram's view where it opened: it then opens above. */
function useRoomBelow(box: React.RefObject<HTMLDivElement | null>): boolean {
  const [up, setUp] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    const view = el?.closest('[data-dg-view]')
    if (el && view && el.getBoundingClientRect().bottom > view.getBoundingClientRect().bottom - 8) setUp(true)
  }, [])
  return up
}

/** A ref for a floating card that calls back when the pointer goes down anywhere outside it. */
function useClickAway(onAway: () => void): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null)
  const cb = useRef(onAway)
  cb.current = onAway
  useEffect(() => {
    const down = (e: PointerEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) cb.current()
    }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [])
  return ref
}
