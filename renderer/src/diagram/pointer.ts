import { useEffect, useRef } from 'react'

/**
 * Follows one press of the pointer to its release. `move` is called only once it has gone further than `slop` pixels
 * (so a click stays a click), then on every move; `end` says whether it moved.
 */
export function trackDrag(e0: { clientX: number; clientY: number }, h: { slop?: number; move: (ev: PointerEvent) => void; end?: (ev: PointerEvent, moved: boolean) => void }): void {
  const slop = h.slop ?? 4
  let moved = false
  const move = (ev: PointerEvent): void => {
    if (!moved && Math.hypot(ev.clientX - e0.clientX, ev.clientY - e0.clientY) < slop) return
    moved = true
    h.move(ev)
  }
  const up = (ev: PointerEvent): void => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    h.end?.(ev, moved)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

/**
 * A diagram's keys while its view is on screen and no field has the keyboard: Ctrl+Z undoes (with Shift, redoes),
 * Ctrl+Y redoes, Delete or Backspace removes what is picked (`remove` says whether there was anything), Esc lets go.
 */
export function useDiagramKeys(view: React.RefObject<HTMLElement | null>, keys: { undo: () => void; redo: () => void; remove?: () => boolean; escape?: () => void }): void {
  const ref = useRef(keys)
  ref.current = keys
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      if (!view.current?.isConnected) return
      const k = ref.current
      const z = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && (z === 'z' || z === 'y')) {
        e.preventDefault()
        return z === 'y' || e.shiftKey ? k.redo() : k.undo()
      }
      if (e.key === 'Escape') k.escape?.()
      if ((e.key === 'Delete' || e.key === 'Backspace') && k.remove?.()) e.preventDefault()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [view])
}
