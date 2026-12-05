import { mergeSteps, type ChatMessage, type ClaudeCodeUpdate } from '../../shared/api'

/**
 * Claude Code's progress, as whole replies. Main sends only the steps that are new or changed (each picture once);
 * this keeps every running reply and puts its steps back together, so a chat that is opened mid-run still gets them
 * all. When an update does not add up (the window was reloaded mid-run), the whole reply is asked for once.
 */
export interface ClaudeProgress {
  chatId: string
  message: ChatMessage
  sessionId?: string
}

const api = window.plotter
const running = new Map<string, ChatMessage>()
const listeners = new Set<(p: ClaudeProgress) => void>()
let off: (() => void) | null = null

/** The whole reply from main (or, finished meanwhile, from the chat file) when an update did not add up. */
async function fetchWhole(u: ClaudeCodeUpdate): Promise<ChatMessage> {
  const now = await api.claudeCode.live(u.message.id).catch(() => null)
  if (now) return now
  const chat = await api.chats.get(u.chatId).catch(() => null)
  return chat?.messages.find((m) => m.id === u.message.id) ?? u.message
}

function show(u: ClaudeCodeUpdate, message: ChatMessage): void {
  if (message.cc?.state === 'running') running.set(message.id, message)
  else running.delete(message.id)
  const p: ClaudeProgress = { chatId: u.chatId, message, ...(u.sessionId ? { sessionId: u.sessionId } : {}) }
  listeners.forEach((l) => l(p))
}

/** At once when the steps add up (updates can come in a burst: each builds on the one before). */
function apply(u: ClaudeCodeUpdate): void {
  const cc = u.message.cc
  if (!cc) return show(u, u.message)
  const steps = mergeSteps(running.get(u.message.id)?.cc?.steps ?? [], u.steps)
  if (steps) return show(u, { ...u.message, cc: { ...cc, steps } })
  void fetchWhole(u).then((m) => show(u, m))
}

/** A chat as read from its file, with any reply still being written as it is now (the file is saved only now and then). */
export function withLive<T extends { messages: ChatMessage[] }>(chat: T): T {
  if (!running.size || !chat.messages.some((m) => running.has(m.id))) return chat
  return { ...chat, messages: chat.messages.map((m) => running.get(m.id) ?? m) }
}

export function onClaudeProgress(listener: (p: ClaudeProgress) => void): () => void {
  off ??= api.claudeCode.onUpdate(apply)
  listeners.add(listener)
  return () => listeners.delete(listener)
}
