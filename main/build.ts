import { activeCompanyId } from '@private/main/company'
import { getChat, updateChatMeta } from './store'
import { createProject, getProject, listProjects } from './projects'
import { flowChanged, projectsChanged, prototypeChanged } from './appEvents'
import { allFlows, flowsOf, saveFlow } from './flow'
import { allPrototypes, getPrototype, prototypesOf, savePrototype } from './prototype'
import { allResearch } from './research'
import type { BuildItem } from '../shared/api'
import { applyFlowOps, isScreen, type Flow, type FlowOp } from '../shared/flow'
import { applyProtoOps, type ProtoElement, type ProtoOp, type ProtoScreen } from '../shared/prototype'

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
export function buildItems(filter: { projectId?: string; chatId?: string }): BuildItem[] {
  const projectOf = (chatId?: string, own?: string): string | undefined => (chatId ? getChat(chatId)?.projectId : undefined) ?? own
  const items: BuildItem[] = [
    ...allResearch().map((r): BuildItem => ({ kind: 'research', id: r.id, title: r.title, chatId: r.chatId, projectId: projectOf(r.chatId, r.projectId), screens: r.refs.length, updatedAt: r.updatedAt })),
    ...allFlows().map((f): BuildItem => ({ kind: 'flow', id: f.id, title: f.title, chatId: f.chatId, projectId: projectOf(f.chatId, f.projectId), screens: f.screens.length, updatedAt: f.updatedAt })),
    ...allPrototypes().map((p): BuildItem => ({ kind: 'prototype', id: p.id, title: p.title, chatId: p.chatId, projectId: projectOf(p.chatId, p.projectId), screens: p.screens.length, updatedAt: p.updatedAt }))
  ]
  return items.filter((i) => (!filter.projectId || i.projectId === filter.projectId) && (!filter.chatId || i.chatId === filter.chatId)).sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Prototype screens taken out with their flow screen, kept so that undoing the delete on the flow brings them back. */
/**
 * Prototype screens taken out with their flow screen, kept so that undoing the delete on the flow brings them back as they
 * were: in their place in the order, as the start if they were, and with the links other pieces had to them.
 */
const putAway = new Map<string, { screen: ProtoScreen; index: number; start: boolean; links: { screen: string; id: string }[] }>()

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
  const back: NonNullable<ReturnType<typeof putAway.get>>[] = []
  let left = p.screens.length
  for (const [fid, s] of was) {
    const n = now.get(fid)
    if (!isScreen(s) || (n && isScreen(n))) continue
    const ps = linked(fid)
    if (!ps || left <= 1) continue
    putAway.set(`${p.id}:${fid}`, {
      screen: ps,
      index: p.screens.indexOf(ps),
      start: p.start === ps.id,
      links: p.screens.flatMap((x) => x.elements.filter((e) => e.link === ps.id).map((e) => ({ screen: x.id, id: e.id })))
    })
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
    if (kept) back.push(kept)
    ops.push(
      kept
        ? { op: 'add_screen', id: kept.screen.id, name: s.name, kind: kept.screen.kind, ...(kept.screen.background ? { background: kept.screen.background } : {}), elements: kept.screen.elements as unknown as Record<string, unknown>[], flow: fid }
        : { op: 'add_screen', name: s.name, kind: s.kind === 'game' ? 'game' : 'app', flow: fid }
    )
  }
  if (!ops.length) return
  try {
    const next = applyProtoOps(p, ops)
    // what came back stands where it stood, starts if it did, and the pieces that led to it lead to it again
    for (const k of back) {
      const at = next.screens.findIndex((x) => x.id === k.screen.id)
      if (at < 0) continue
      const [screen] = next.screens.splice(at, 1)
      next.screens.splice(Math.min(k.index, next.screens.length), 0, screen!)
      if (k.start) next.start = screen!.id
      for (const l of k.links) {
        const e = next.screens.find((x) => x.id === l.screen)?.elements.find((x) => x.id === l.id)
        if (e && !e.link) e.link = screen!.id
      }
    }
    savePrototype({ ...next, updatedAt: Date.now() })
    prototypeChanged(p.id, true)
  } catch {
    // a prototype the edit cannot apply to stays as it was; the Build panel's update offer still shows what differs
  }
}

/** What a way made from a prototype element is called: what the user does with it. */
const wayName = (e: ProtoElement): string => (e.kind === 'player' ? 'lose all health' : e.job === 'goal' ? 'reach the goal' : e.label.trim().slice(0, 40) || (e.kind === 'button' ? 'click' : 'go on'))

/**
 * Every prototype screen has its card on the flow: a screen the prototype has and the flow does not (one Plotter made
 * beyond the flow, such as a second level) gets a card, linked to it, with the ways its buttons, goal and player lead
 * along (and the ways into it from other screens). And whether a flow screen is played follows its prototype screen (a
 * player on it), so nobody has to say so. Says whether anything changed.
 */
export function adoptScreens(chatId: string): boolean {
  const f = flowsOf(chatId)[0]
  const p = prototypesOf(chatId)[0]
  if (!f || !p) return false
  const toFlow = new Map<string, string>()
  for (const ps of p.screens) {
    const fs = f.screens.find((s) => s.id === ps.flowId) ?? f.screens.find((s) => isScreen(s) && s.name.toLowerCase() === ps.name.toLowerCase())
    if (fs) toFlow.set(ps.id, fs.id)
  }
  const loose = p.screens.filter((ps) => !toFlow.has(ps.id))
  const fops: FlowOp[] = []
  const pops: ProtoOp[] = []
  // played or not, as its prototype screen is (screens with no screen of their own stay as they are)
  for (const ps of p.screens) {
    const fs = f.screens.find((s) => s.id === toFlow.get(ps.id))
    const kind = ps.elements.some((e) => e.kind === 'player') ? 'game' : 'app'
    if (fs && isScreen(fs) && fs.kind !== kind) fops.push({ op: 'update_screen', screen: fs.id, kind })
  }
  const names = new Set(f.screens.map((s) => s.name.toLowerCase()))
  loose.forEach((ps, i) => {
    const fid = `s${Date.now().toString(36)}${i}`
    let name = ps.name
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${ps.name} ${n}`
    names.add(name.toLowerCase())
    toFlow.set(ps.id, fid)
    fops.push({ op: 'add_screen', id: fid, name, kind: ps.kind === 'game' ? 'game' : 'app' })
    pops.push({ op: 'update_screen', screen: ps.id, flow: fid })
  })
  const looseIds = new Set(loose.map((ps) => ps.id))
  const made = new Set<string>()
  for (const ps of p.screens)
    for (const e of ps.elements) {
      const from = toFlow.get(ps.id)
      const to = e.link ? toFlow.get(e.link) : undefined
      if (!from || !to || from === to || !(looseIds.has(ps.id) || looseIds.has(e.link!))) continue
      if (made.has(`${from}>${to}`) || f.links.some((l) => l.from === from && l.to === to)) continue
      made.add(`${from}>${to}`)
      fops.push({ op: 'link', from, to, action: wayName(e) })
    }
  if (!fops.length) return false
  const next = applyFlowOps(f, fops)
  saveFlow(next)
  flowChanged(next.id, chatId, true)
  if (pops.length) {
    savePrototype({ ...applyProtoOps(p, pops), updatedAt: Date.now() })
    prototypeChanged(p.id, true)
  }
  return true
}

/** The same, for the chat a prototype belongs to (the Build panel asks when it opens). */
export function adoptScreensOf(protoId: string): boolean {
  const chatId = getPrototype(protoId)?.chatId
  return chatId ? adoptScreens(chatId) : false
}
