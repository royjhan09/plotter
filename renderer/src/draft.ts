import { useSyncExternalStore } from 'react'

/**
 * A message put ready in a chat's box from elsewhere (a plugin screen, the Market's Combine with…): the chat takes it
 * now if it is open, or when it opens (the user reads it and sends it).
 */
const DRAFT_EVENT = 'plotter-draft'
let pending: { chatId?: string; text: string } | null = null

export function askDraft(chatId: string | null | undefined, text: string): void {
  pending = { ...(chatId ? { chatId } : {}), text }
  window.dispatchEvent(new CustomEvent(DRAFT_EVENT, { detail: pending }))
}

/** The ready message for this chat, once (null: none). */
export function takeDraft(chatId: string | null | undefined): string | null {
  if (!pending || (pending.chatId ?? null) !== (chatId ?? null)) return null
  const t = pending.text
  pending = null
  return t
}

/** Calls back with each ready message for the chat now open (read through chatId, which may change). */
export function onDraft(chatId: () => string | null | undefined, fill: (text: string) => void): () => void {
  const on = (): void => {
    const t = takeDraft(chatId())
    if (t !== null) fill(t)
  }
  window.addEventListener(DRAFT_EVENT, on)
  return () => window.removeEventListener(DRAFT_EVENT, on)
}

/**
 * The text in a chat's message box, kept outside React state: the box subscribes to it (useDraft) and redraws on each
 * key; the chat reads it when it needs it (draftBox.get()) and so does not redraw on every key. Kept in the chat's
 * state, each key redrew the whole chat screen.
 */
export interface DraftBox {
  get: () => string
  set: (v: string | ((prev: string) => string)) => void
  subscribe: (listener: () => void) => () => void
}

export function makeDraftBox(): DraftBox {
  let text = ''
  const listeners = new Set<() => void>()
  return {
    get: () => text,
    set: (v) => {
      const next = typeof v === 'function' ? v(text) : v
      if (next === text) return
      text = next
      listeners.forEach((l) => l())
    },
    subscribe: (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    }
  }
}

/** The box's text, redrawing the piece that calls it whenever it changes. */
export const useDraft = (box: DraftBox): string => useSyncExternalStore(box.subscribe, box.get)

/** Something worked out from the box's text, redrawing the piece that calls it only when that changes. */
export const useDraftValue = <T extends string | number | boolean | null>(box: DraftBox, pick: (text: string) => T): T => useSyncExternalStore(box.subscribe, () => pick(box.get()))
