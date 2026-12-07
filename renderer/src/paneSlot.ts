import { useSyncExternalStore } from 'react'

/**
 * Where something that belongs to a chat is drawn by the app, with a portal, so it sits under that chat's top bar and
 * the chat's own header buttons open and close it: a panel (the workflow diagram) on the right of the chat's area,
 * like the brainstorm board and Decided; and tools (the browser and the terminal) on the right of everything the
 * chat has open. Each pane registers its slots.
 */
export type SlotKind = 'panel' | 'tools'
type Side = 'left' | 'right'
const slots: Record<`${SlotKind}:${Side}`, HTMLElement | null> = { 'panel:left': null, 'panel:right': null, 'tools:left': null, 'tools:right': null }
const listeners = new Set<() => void>()

export function setPaneSlot(side: Side, el: HTMLElement | null, kind: SlotKind = 'panel'): void {
  if (slots[`${kind}:${side}`] === el) return
  slots[`${kind}:${side}`] = el
  for (const l of listeners) l()
}

export function usePaneSlot(side: Side, kind: SlotKind = 'panel'): HTMLElement | null {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    () => slots[`${kind}:${side}`]
  )
}
