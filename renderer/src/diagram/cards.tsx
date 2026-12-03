import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { trackDrag } from './pointer'
import type { Camera } from './camera'

/**
 * The small cards that float over a diagram, in diagram units (they move with it) but at their own size at any zoom.
 * The diagram's view is marked `data-dg-view` and its items `data-dg-item`; the cards mark themselves `data-dg-float`.
 */

/**
 * An item's details, beside it: on its right (its left when the view has no room there), moved up or down to stay
 * in view and never taller than it (what is inside scrolls). It is dragged anywhere by the grip along its top and
 * stays there while open. It closes by its ×, a click away (pressed and let go in place, never a drag across the
 * diagram), Enter, or when it goes (another item's details take its place): all of these keep what was typed
 * (`onClose(true)`); Esc drops it (`onClose(false)`). `onClose` is called once; what is inside closes it through the
 * `close` it is given.
 */
export function DetailsCard({
  item,
  itemW,
  k,
  camera,
  className,
  onClose,
  children
}: {
  item: { x: number; y: number }
  itemW: number
  k: number
  camera: Camera
  className: string
  onClose: (keep: boolean) => void
  children: (close: (keep: boolean) => void) => React.ReactNode
}): React.JSX.Element {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const closed = useRef(false)
  const close = (keep: boolean): void => {
    if (closed.current) return
    closed.current = true
    closeRef.current(keep)
  }
  const closeOnce = useRef(close)
  useEffect(() => () => closeOnce.current(true), [])
  const box = useRef<HTMLDivElement | null>(null)
  useClickNotDrag(box, () => close(true))
  const [spot, setSpot] = useState({ x: item.x + itemW + 12, y: item.y })
  useLayoutEffect(() => {
    const el = box.current
    const view = el?.closest('[data-dg-view]')?.getBoundingClientRect()
    if (!el || !view) return
    el.style.maxHeight = `${Math.max(160, view.height - 16)}px`
    const r = el.getBoundingClientRect()
    let { x, y } = spot
    if (r.right > view.right - 8) x = item.x - 12 - r.width / k
    if (r.bottom > view.bottom - 8) y -= (r.bottom - view.bottom + 8) / k
    if (r.top + (y - spot.y) * k < view.top + 8) y += (view.top + 8 - (r.top + (y - spot.y) * k)) / k
    if (x !== spot.x || y !== spot.y) setSpot({ x, y })
  }, [])
  // by its grip: it follows the pointer one to one at any zoom (the diagram scrolling when it nears the edge)
  const grab = (e: React.PointerEvent): void => {
    e.preventDefault()
    const m = camera.toMap(e.clientX, e.clientY)
    const off = { x: m.x - spot.x, y: m.y - spot.y }
    trackDrag(e, {
      slop: 0,
      move: (ev) => {
        const cx = ev.clientX
        const cy = ev.clientY
        const put = (): void => ((p) => setSpot({ x: p.x - off.x, y: p.y - off.y }))(camera.toMap(cx, cy))
        put()
        camera.edge.follow(cx, cy, put)
      },
      end: () => camera.edge.stop()
    })
  }
  return (
    <div
      ref={box}
      data-dg-float=""
      className={`flow-editor ${className}`}
      style={{ left: spot.x, top: spot.y, scale: String(1 / k) }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => (e.key === 'Escape' ? close(false) : e.key === 'Enter' && !e.shiftKey && (e.target as HTMLElement).tagName !== 'BUTTON' && (e.preventDefault(), close(true)))}
    >
      <div className="flow-details-grip" title="Drag to move" onPointerDown={grab}>
        <button className="flow-details-x" title="Close" aria-label="Close" onPointerDown={(e) => e.stopPropagation()} onClick={() => close(true)}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {children(close)}
    </div>
  )
}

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

/**
 * Calls back on a click outside a card: pressed and let go in place, so dragging the diagram to look round never
 * counts. A click on an item or another floating card is theirs to handle (they open their own).
 */
function useClickNotDrag(box: React.RefObject<HTMLDivElement | null>, onAway: () => void): void {
  const cb = useRef(onAway)
  cb.current = onAway
  useEffect(() => {
    let start: { x: number; y: number } | null = null
    const down = (e: PointerEvent): void => {
      const t = e.target as Element | null
      start = box.current?.contains(t) || t?.closest?.('[data-dg-item], [data-dg-float]') ? null : { x: e.clientX, y: e.clientY }
    }
    const up = (e: PointerEvent): void => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) cb.current()
      start = null
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
    }
  }, [])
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
