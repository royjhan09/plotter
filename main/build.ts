import { activeCompanyId } from '@private/main/company'
import { getChat, updateChatMeta } from './store'
import { createProject, getProject, listProjects } from './projects'
import { projectsChanged } from './appEvents'
import { allFlows } from './flow'
import { allPrototypes } from './prototype'
import type { BuildItem } from '../shared/api'

/**
 * What a chat makes to try (its flow and its prototype) belongs to a project: a chat that draws a flow or makes a
 * prototype joins one by itself (the open company's project of that name, else a new one named after what is being
 * made), and a project's page lists what its chats have made.
 */

/** Puts a chat in a project when it is in none yet; says which. No model call: a name is enough. */
export function joinProject(chatId: string, name: string): string | undefined {
  const chat = getChat(chatId)
  if (!chat) return undefined
  if (chat.projectId && getProject(chat.projectId)) return chat.projectId
  const company = activeCompanyId()
  const title = name.trim() || chat.title || 'New project'
  const id = listProjects().find((p) => (p.companyId ?? company) === company && p.name.toLowerCase() === title.toLowerCase())?.id ?? createProject(title, company).id
  updateChatMeta(chatId, { projectId: id })
  projectsChanged()
  return id
}

/** The flows and prototypes made in a project's chats (or in every chat), newest first. */
export function buildItems(filter: { projectId?: string }): BuildItem[] {
  const projectOf = (chatId?: string, own?: string): string | undefined => (chatId ? getChat(chatId)?.projectId : undefined) ?? own
  const items: BuildItem[] = [
    ...allFlows().map((f): BuildItem => ({ kind: 'flow', id: f.id, title: f.title, chatId: f.chatId, projectId: projectOf(f.chatId, f.projectId), screens: f.screens.length, updatedAt: f.updatedAt })),
    ...allPrototypes().map((p): BuildItem => ({ kind: 'prototype', id: p.id, title: p.title, chatId: p.chatId, projectId: projectOf(p.chatId, p.projectId), screens: p.screens.length, updatedAt: p.updatedAt }))
  ]
  return items.filter((i) => !filter.projectId || i.projectId === filter.projectId).sort((a, b) => b.updatedAt - a.updatedAt)
}
