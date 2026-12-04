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
