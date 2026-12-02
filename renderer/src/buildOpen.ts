import type { BuildStep } from './Build'

/**
 * A step of a chat's Build panel asked for from elsewhere (a project's page opening one of its flows or prototypes):
 * kept until that chat is on screen, which then opens its Build panel at the step. A chat already on screen hears
 * the ask at once.
 */
let wanted: { chatId: string; step: BuildStep } | null = null

export function openBuild(chatId: string, step: BuildStep): void {
  wanted = { chatId, step }
  window.dispatchEvent(new CustomEvent('plotter-open-build', { detail: chatId }))
}

/** The step asked for this chat, if any (asked once: taking it clears it). */
export function takeBuild(chatId: string | undefined): BuildStep | null {
  if (!chatId || wanted?.chatId !== chatId) return null
  const step = wanted.step
  wanted = null
  return step
}
