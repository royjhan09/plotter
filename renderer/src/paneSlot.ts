import { useSyncExternalStore } from 'react'

/**
 * Where a panel that belongs to a chat (the workflow diagram) is drawn: a slot on the right of that chat's pane, under
 * its top bar, so the chat's own header buttons open and close it and it sits like the chat's other panels (the
 * brainstorm board, Decided). Each pane registers its slot; the app draws the panel into it with a portal.
 */
const slots: Record<'left' | 'right', HTMLElement | null> = { left: null, right: null }
const listeners = new Set<() => void>()

export function setPaneSlot(side: 'left' | 'right', el: HTMLElement | null): void {
  if (slots[side] === el) return
  slots[side] = el
  for (const l of listeners) l()
}

export function usePaneSlot(side: 'left' | 'right'): HTMLElement | null {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    () => slots[side]
  )
}
