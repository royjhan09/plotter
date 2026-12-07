import type { BuildItem, ChatSummary } from './api'
import type { WorkflowSummary } from './workflow'

/**
 * The project's features, listed under their kind's icon in the top bar: a project can have several of each (as it has
 * several chats), each made in one of its chats. A chat outside a project lists only its own.
 */
export type FeatureKind = 'workflow' | 'board' | 'build'

export interface FeatureRow {
  kind: FeatureKind
  /** A workflow's id; for a board or a build, its chat's (one of each per chat). */
  id: string
  chatId?: string
  title: string
  /** The chat it lives in. */
  chatTitle: string
  /** A few words on what is in it (12 notes, Flow · Prototype). */
  note: string
  /** Made in the chat being worked in. */
  here: boolean
  updatedAt: number
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** The project's workflows, newest first. */
export function workflowRows(list: WorkflowSummary[], here: string | null): FeatureRow[] {
  return [...list]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((w) => ({ kind: 'workflow', id: w.id, ...(w.chatId ? { chatId: w.chatId } : {}), title: w.title, chatTitle: w.chatTitle ?? '', note: w.routes.length > 1 ? plural(w.routes.length, 'route') : '', here: !!here && w.chatId === here, updatedAt: w.updatedAt }))
}

/** The brainstorm boards: one per chat that has one, in the project (or only the chat being worked in, outside one). */
export function boardRows(chats: ChatSummary[], projectId: string | undefined, here: string | null): FeatureRow[] {
  return chats
    .filter((c) => c.board !== undefined && !c.archived && (projectId ? c.projectId === projectId : c.id === here))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((c) => ({ kind: 'board', id: c.id, chatId: c.id, title: c.title || 'Brainstorm', chatTitle: c.title, note: plural(c.board ?? 0, 'note'), here: c.id === here, updatedAt: c.updatedAt }))
}

const STEP_ORDER: BuildItem['kind'][] = ['research', 'flow', 'prototype']
const STEP_LABEL: Record<BuildItem['kind'], string> = { research: 'Research', flow: 'Flow', prototype: 'Prototype' }

/** The builds: a chat's research, flow and prototype are one build, named after its newest piece, newest first. */
export function buildRows(items: BuildItem[], chats: ChatSummary[], here: string | null): FeatureRow[] {
  const byChat = new Map<string, BuildItem[]>()
  for (const i of items) if (i.chatId) byChat.set(i.chatId, [...(byChat.get(i.chatId) ?? []), i])
  const titleOf = new Map(chats.map((c) => [c.id, c.title]))
  return [...byChat.entries()]
    .map(([chatId, list]): FeatureRow => {
      const newest = list.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a))
      const steps = STEP_ORDER.filter((k) => list.some((i) => i.kind === k)).map((k) => STEP_LABEL[k])
      return { kind: 'build', id: chatId, chatId, title: newest.title, chatTitle: titleOf.get(chatId) ?? '', note: steps.join(' · '), here: chatId === here, updatedAt: newest.updatedAt }
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** A row's second line: where it lives (This chat, or its chat's name unless that is its own name too) and its note. */
export function rowLine(r: FeatureRow): string {
  const where = r.here ? 'This chat' : r.chatTitle === r.title ? '' : r.chatTitle
  return [where, r.note].filter(Boolean).join(' · ')
}
