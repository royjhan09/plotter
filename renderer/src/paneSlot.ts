import { useSyncExternalStore } from 'react'

/**
 * Where a chat's board or Build is drawn: the app's one features column, beside the chats. The chat keeps drawing it
 * (its step, its data, its AI calls) and puts it there with a portal.
 */
let slot: HTMLElement | null = null
const listeners = new Set<() => void>()

export function setFeatureSlot(el: HTMLElement | null): void {
  if (slot === el) return
  slot = el
  for (const l of listeners) l()
}

export function useFeatureSlot(): HTMLElement | null {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    () => slot
  )
}
