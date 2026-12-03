import { activeCompanyId } from '@private/main/company'
import { getChat, updateChatMeta } from './store'
import { createProject, getProject, listProjects } from './projects'
import { projectsChanged, prototypeChanged } from './appEvents'
import { allFlows } from './flow'
import { allPrototypes, prototypesOf, savePrototype } from './prototype'
import type { BuildItem } from '../shared/api'
import { isScreen, type Flow } from '../shared/flow'
import { applyProtoOps, type ProtoOp, type ProtoScreen } from '../shared/prototype'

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

/** Prototype screens taken out with their flow screen, kept so that undoing the delete on the flow brings them back. */
const putAway = new Map<string, ProtoScreen>()

/**
 * The flow and its prototype stay one: a screen added on the flow by hand gets a screen in the prototype (blank, named
 * like it), a screen renamed there is renamed here, and one deleted there (or turned into a step, which has no screen)
 * goes here too, kept aside so an undo on the flow brings it back as it was. Plotter's own flow edits do not come here:
 * the prototype is updated to them from the Build panel's offer, with real content.
 */
export function syncPrototype(before: Flow | null, after: Flow): void {
  const p = after.chatId ? prototypesOf(after.chatId)[0] : undefined
  if (!p) return
  const was = new Map((before?.screens ?? []).map((s) => [s.id, s]))
  const now = new Map(after.screens.map((s) => [s.id, s]))
  const linked = (fid: string): ProtoScreen | undefined => p.screens.find((x) => x.flowId === fid)
  const ops: ProtoOp[] = []
  let left = p.screens.length
  for (const [fid, s] of was) {
    const n = now.get(fid)
    if (!isScreen(s) || (n && isScreen(n))) continue
    const ps = linked(fid)
    if (!ps || left <= 1) continue
    putAway.set(`${p.id}:${fid}`, ps)
    ops.push({ op: 'remove_screen', screen: ps.id })
    left--
  }
  for (const [fid, s] of now) {
    if (!isScreen(s)) continue
    const w = was.get(fid)
    const ps = linked(fid)
    if (w && isScreen(w)) {
      if (ps && w.name !== s.name) ops.push({ op: 'update_screen', screen: ps.id, name: s.name })
      continue
    }
    if (ps) continue
    const kept = putAway.get(`${p.id}:${fid}`)
    putAway.delete(`${p.id}:${fid}`)
    ops.push(
      kept
        ? { op: 'add_screen', id: kept.id, name: s.name, kind: kept.kind, ...(kept.background ? { background: kept.background } : {}), elements: kept.elements as unknown as Record<string, unknown>[], flow: fid }
        : { op: 'add_screen', name: s.name, kind: s.kind === 'game' ? 'game' : 'app', flow: fid }
    )
  }
  if (!ops.length) return
  try {
    savePrototype({ ...applyProtoOps(p, ops), updatedAt: Date.now() })
    prototypeChanged(p.id, true)
  } catch {
    // a prototype the edit cannot apply to stays as it was; the Build panel's update offer still shows what differs
  }
}
