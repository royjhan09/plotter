import { app } from 'electron'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Chat, Project, RoleDeployment, ToolChanges, WayMark } from '../shared/api'
import { applyDecided, nextDecisionId, type Decision } from '../shared/decisions'
import { isProjectKind, type ProjectKind } from '../shared/api'
import { cleanScope, oldScope, scopeLine, type ProjectScope } from '../shared/scope'
import { getChat, listChats } from './store'
import { writeAtomic } from './files'

/**
 * Projects: groups of chats (ChatGPT and Claude Code) that share one Decided list: what the project settled, noted by
 * its chats' replies and edited by the user, sent with each message capped to its newest (see shared/decisions.ts).
 */

const path = (): string => join(app.getPath('userData'), 'projects.json')

export function listProjects(): Project[] {
  let list: (Project & { notes?: OldNote[] })[]
  try {
    list = JSON.parse(readFileSync(path(), 'utf8')) as typeof list
  } catch {
    return []
  }
  // projects once kept a shared memory of notes: they become the project's decisions under Notes, once; and a scope
  // saved before its questions were the common ones is converted, once
  if (!list.some((p) => p.notes?.length || oldScope(p.scope))) return list
  return write(list.map(notesToDecisions).map(scopeNow))
}

/** A project's scope as its questions are now (see cleanScope). */
function scopeNow<P extends Project>(p: P): P {
  if (!oldScope(p.scope)) return p
  const { scope, ...rest } = p
  const now = cleanScope(scope)
  return (now ? { ...rest, scope: now } : rest) as P
}

interface OldNote {
  id?: string
  text?: string
  by?: string
  at?: number
}

/**
 * A project as saved before its notes became decisions: each note a decision under Notes. An empty notes list stays on
 * disk, so a copy of the app still running an older build (the desktop app until it is next started) can read it.
 */
export function notesToDecisions(p: Project & { notes?: OldNote[] }): Project {
  const { notes, ...rest } = p
  if (!notes?.length) return p
  const decisions = [...(rest.decisions ?? [])]
  for (const n of notes) {
    if (typeof n?.text !== 'string' || !n.text.trim() || decisions.some((d) => d.text.toLowerCase() === n.text!.trim().toLowerCase())) continue
    decisions.push({ id: nextDecisionId(decisions, 'project'), topic: 'Notes', text: n.text.trim().slice(0, 300), at: typeof n.at === 'number' ? n.at : Date.now(), by: n.by === 'You' ? 'you' : 'chat' })
  }
  return { ...rest, notes: [], ...(decisions.length ? { decisions } : {}) } as Project
}

function write(list: Project[]): Project[] {
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeAtomic(path(), JSON.stringify(list, null, 2))
  return list
}

const newId = (): string => Math.random().toString(36).slice(2, 10)

export const getProject = (id: string | undefined): Project | null => (id ? (listProjects().find((p) => p.id === id) ?? null) : null)

export function createProject(name: string, companyId?: string): Project {
  const now = Date.now()
  const p: Project = { id: newId(), name: name.trim().slice(0, 80) || 'New project', ...(companyId ? { companyId } : {}), createdAt: now, updatedAt: now }
  write([...listProjects(), p])
  return p
}

/** Moves every project of one company to another (its company was removed). */
export function moveProjectsToCompany(from: string, to: string): void {
  const all = listProjects()
  if (all.some((p) => p.companyId === from)) write(all.map((p) => (p.companyId === from ? { ...p, companyId: to, updatedAt: Date.now() } : p)))
}

export function renameProject(id: string, name: string): Project[] {
  const clean = name.trim().slice(0, 80)
  if (!clean) return listProjects()
  return write(listProjects().map((p) => (p.id === id ? { ...p, name: clean, updatedAt: Date.now() } : p)))
}

export function removeProject(id: string): Project[] {
  return write(listProjects().filter((p) => p.id !== id))
}

function update(id: string, change: (p: Project) => Project): Project {
  const list = listProjects()
  const i = list.findIndex((p) => p.id === id)
  if (i < 0) throw new Error('That project no longer exists.')
  const next = { ...change(list[i]!), updatedAt: Date.now() }
  list[i] = next
  write(list)
  return next
}

/** The user changed the project's Decided list (the Decided panel, its page's Decided tab). */
export function setProjectDecisions(id: string, list: Decision[]): Project {
  return update(id, (p) => ({ ...p, decisions: list.slice(-200) }))
}

/** Puts a reply's decisions in the project's list; the ids it added or changed come back as fresh. */
export function addProjectDecisions(id: string, items: Parameters<typeof applyDecided>[1], msgId: string | undefined, chatId: string | undefined): { project: Project; fresh: string[] } {
  let fresh: string[] = []
  const project = update(id, (p) => {
    const r = applyDecided(p.decisions ?? [], items, msgId, Date.now(), 'project', chatId)
    fresh = r.fresh
    return { ...p, decisions: r.list }
  })
  return { project, fresh }
}

/** The design kit the project's chats build with; null goes back to the default kit. */
export function setProjectKit(id: string, kitId: string | null): Project {
  return update(id, (p) => {
    const { kitId: _old, ...rest } = p
    return kitId ? { ...rest, kitId } : rest
  })
}

/** The brand the project's chats build with: a brand's id, 'none' (no brand), or null for the default. */
export function setProjectBrand(id: string, brandId: string | null): Project {
  return update(id, (p) => {
    const { brandId: _old, ...rest } = p
    return brandId ? { ...rest, brandId } : rest
  })
}

/** What the project is, chosen by the user (null: back to the guess). */
/** Picks the version of a kit rule a project builds with for one topic (null: none, the builder picks by the case). */
export function setRulePick(id: string, topic: string, ruleId: string | null): Project {
  return update(id, (p) => {
    const picks = { ...(p.rulePicks ?? {}) }
    if (ruleId) picks[topic] = ruleId
    else delete picks[topic]
    const { rulePicks: _old, ...rest } = p
    return Object.keys(picks).length ? { ...rest, rulePicks: picks } : rest
  })
}

export function setProjectKinds(id: string, kinds: ProjectKind[] | null): Project {
  return update(id, (p) => {
    const { kinds: _old, ...rest } = p
    const clean = [...new Set((kinds ?? []).filter(isProjectKind))]
    return clean.length ? { ...rest, kinds: clean } : rest
  })
}

/**
 * A project's scope (null: not said). The user's own answers also confirm what the project is: its kinds as guessed
 * become its own (given as confirmed), so they stop showing as a guess.
 */
export function setProjectScope(id: string, scope: ProjectScope | null, confirmKinds?: ProjectKind[]): Project {
  return update(id, (p) => {
    const { scope: _old, ...rest } = p
    const clean = cleanScope(scope)
    const kinds = !p.kinds?.length && confirmKinds?.length && clean ? { kinds: [...new Set(confirmKinds.filter(isProjectKind))] } : {}
    return clean ? { ...rest, ...kinds, scope: clean } : { ...rest, ...kinds }
  })
}

/** The user's word on a release check: it holds (confirmed), or its risk is accepted with why; null takes either back. */
export function setReleaseWord(id: string, checkId: string, word: { confirmed: boolean } | { risk: string | null }): Project {
  return update(id, (p) => {
    const confirmed = { ...(p.release?.confirmed ?? {}) }
    const risks = { ...(p.release?.risks ?? {}) }
    if ('confirmed' in word) {
      if (word.confirmed) confirmed[checkId] = Date.now()
      else delete confirmed[checkId]
    } else if (word.risk?.trim()) risks[checkId] = { why: word.risk.trim().slice(0, 300), at: Date.now() }
    else delete risks[checkId]
    const { release: _old, ...rest } = p
    const release = { ...(Object.keys(confirmed).length ? { confirmed } : {}), ...(Object.keys(risks).length ? { risks } : {}) }
    return Object.keys(release).length ? { ...rest, release } : rest
  })
}

/** The workflow a project follows as its way (null: the one its kinds pick). */
export function setProjectWay(id: string, workflowId: string | null): Project {
  return update(id, (p) => {
    const { way: _old, ...rest } = p
    return workflowId ? { ...rest, way: workflowId } : rest
  })
}

/** The user's word on a step of a project's way (null: taken back). */
export function setWayMark(id: string, stepId: string, mark: WayMark | null): Project {
  return update(id, (p) => {
    const marks = { ...(p.wayMarks ?? {}) }
    if (mark) marks[stepId] = { as: mark.as, ...(mark.note?.trim() ? { note: mark.note.trim().slice(0, 300) } : {}), at: mark.at }
    else delete marks[stepId]
    const { wayMarks: _old, ...rest } = p
    return Object.keys(marks).length ? { ...rest, wayMarks: marks } : rest
  })
}

/** A game's stack (null: none). */
/** A project's changes to its automatic tool set (none left: back to what its kinds pick). */
export function setProjectTools(id: string, tools: ToolChanges): Project {
  return update(id, (p) => {
    const { tools: _old, ...rest } = p
    const add = [...new Set(tools.add.map(String))]
    const remove = [...new Set(tools.remove.map(String))]
    const asked = (tools.asked ?? []).slice(-12)
    return add.length || remove.length || asked.length ? { ...rest, tools: { add, remove, ...(asked.length ? { asked } : {}) } } : rest
  })
}

/** The Recruiter's suggested team for a project (or that it is working on one). */
export function setRecruit(id: string, recruit: Project['recruit'] | ((r: Project['recruit']) => Project['recruit'])): Project | null {
  const list = listProjects()
  const p = list.find((x) => x.id === id)
  if (!p) return null
  p.recruit = typeof recruit === 'function' ? recruit(p.recruit) : recruit
  write(list)
  return p
}

/** Puts a role to work in a project (its tools picked for this project, its notes), or updates it there. */
export function setProjectRole(id: string, d: RoleDeployment): Project {
  const list = listProjects()
  const p = list.find((x) => x.id === id)
  if (!p) throw new Error('No such project.')
  const ids = (v: unknown): string[] | undefined => (Array.isArray(v) ? [...new Set(v.map((x) => String(x)))].slice(0, 60) : undefined)
  const skillIds = ids(d.skillIds)
  const marketIds = ids(d.marketIds)
  const clean: RoleDeployment = {
    roleId: String(d.roleId),
    tools: Array.isArray(d.tools) ? d.tools.slice(0, 12) : [],
    // which of the role's own skills and tools it uses here (unset: all)
    ...(skillIds ? { skillIds } : {}),
    ...(marketIds ? { marketIds } : {}),
    ...(d.notes?.trim() ? { notes: d.notes.trim().slice(0, 800) } : {})
  }
  p.roles = [...(p.roles ?? []).filter((r) => r.roleId !== clean.roleId), clean]
  p.updatedAt = Date.now()
  write(list)
  return p
}

export function removeProjectRole(id: string, roleId: string): Project {
  const list = listProjects()
  const p = list.find((x) => x.id === id)
  if (!p) throw new Error('No such project.')
  p.roles = (p.roles ?? []).filter((r) => r.roleId !== roleId)
  p.updatedAt = Date.now()
  write(list)
  return p
}

/** How a role works in a project, if it was put to work there. */
export const roleInProject = (projectId: string | undefined, roleId: string | undefined): RoleDeployment | undefined =>
  projectId && roleId ? getProject(projectId)?.roles?.find((r) => r.roleId === roleId) : undefined

/** The project as a chat sees it: its name and the other chats in it (its decisions go with the Decided note). */
export function projectContext(chat: Pick<Chat, 'id' | 'projectId'>): { project: Project; text: string } | null {
  const project = getProject(chat.projectId)
  if (!project) return null
  const others = listChats()
    .filter((c) => c.projectId === project.id && c.id !== chat.id && !c.archived)
    .slice(0, 12)
    .map((c) => `- ${c.kind === 'claude' ? 'Claude Code' : 'ChatGPT'}: ${c.title}`)
  const scope = scopeLine(project.scope, project.kinds)
  const text = [`This chat is part of the project "${project.name}".`, others.length ? `Other chats in it:\n${others.join('\n')}` : 'It is the only chat in the project so far.', scope && `${scope}. Work only within it: offer nothing it rules out.`].filter(Boolean).join('\n')
  return { project, text }
}

/** A short digest of a chat for another chat: its title and its last few turns, clipped. */
export function chatDigest(chatId: string | null, turns = 6, clip = 700): string {
  const chat = chatId ? getChat(chatId) : null
  if (!chat) return 'The chat beside it is new: nothing has been said there yet.'
  const msgs = chat.messages.filter((m) => m.text.trim() || m.from).slice(-turns)
  const lines = msgs.map((m) => {
    const who = m.role === 'user' ? (m.from?.kind === 'side' ? `Sent over from the ${m.from.sender === 'claude' ? 'Claude Code' : 'ChatGPT'} chat` : 'User') : chat.kind === 'claude' ? 'Claude Code' : 'ChatGPT'
    const body = `${m.text}${m.from ? `\n[attached: ${m.from.text}]` : ''}`.replace(/```(ui|chart|mermaid)[\s\S]*?```/g, '[a $1 visual]').trim()
    return `${who}: ${body.length > clip ? `${body.slice(0, clip)}…` : body}`
  })
  return `"${chat.title}" (${chat.kind === 'claude' ? 'Claude Code' : 'ChatGPT'}, ${chat.messages.length} messages). Its last turns:\n${lines.join('\n\n') || '(nothing yet)'}`
}
