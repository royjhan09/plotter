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

/**
 * The brainstorms: one per chat with notes or research, in the project (or only the chat being worked in, outside
 * one). items: the project's build items, whose research belongs to its chat's brainstorm.
 */
export function boardRows(chats: ChatSummary[], projectId: string | undefined, here: string | null, items: BuildItem[] = []): FeatureRow[] {
  const refs = new Map(items.flatMap((i) => (i.kind === 'research' && i.chatId ? [[i.chatId, i] as const] : [])))
  return chats
    .filter((c) => (c.board !== undefined || refs.has(c.id)) && !c.archived && (projectId ? c.projectId === projectId : c.id === here))
    .map((c) => ({ c, r: refs.get(c.id) }))
    .sort((a, b) => Math.max(b.c.updatedAt, b.r?.updatedAt ?? 0) - Math.max(a.c.updatedAt, a.r?.updatedAt ?? 0))
    .map(({ c, r }): FeatureRow => ({ kind: 'board', id: c.id, chatId: c.id, title: c.title || 'Brainstorm', chatTitle: c.title, note: [c.board !== undefined ? plural(c.board, 'note') : '', r ? plural(r.screens, 'reference') : ''].filter(Boolean).join(' · '), here: c.id === here, updatedAt: Math.max(c.updatedAt, r?.updatedAt ?? 0) }))
}

const STEP_LABEL: Record<'flow' | 'prototype', string> = { flow: 'Map', prototype: 'Screens' }

/** The builds: a chat's flow and prototype are one build (its map and its screens), named after its newest piece, newest first. */
export function buildRows(items: BuildItem[], chats: ChatSummary[], here: string | null): FeatureRow[] {
  const byChat = new Map<string, BuildItem[]>()
  for (const i of items) if (i.chatId && i.kind !== 'research') byChat.set(i.chatId, [...(byChat.get(i.chatId) ?? []), i])
  const titleOf = new Map(chats.map((c) => [c.id, c.title]))
  return [...byChat.entries()]
    .map(([chatId, list]): FeatureRow => {
      const newest = list.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a))
      const steps = (['flow', 'prototype'] as const).filter((k) => list.some((i) => i.kind === k)).map((k) => STEP_LABEL[k])
      return { kind: 'build', id: chatId, chatId, title: newest.title, chatTitle: titleOf.get(chatId) ?? '', note: steps.join(' · '), here: chatId === here, updatedAt: newest.updatedAt }
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** A row's second line: where it lives (This chat, or its chat's name unless that is its own name too) and its note. */
export function rowLine(r: FeatureRow): string {
  const where = r.here ? 'This chat' : r.chatTitle === r.title ? '' : r.chatTitle
  return [where, r.note].filter(Boolean).join(' · ')
}
