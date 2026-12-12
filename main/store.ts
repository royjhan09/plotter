import { app, safeStorage } from 'electron'
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { writeAtomic } from './files'
import { DEFAULT_FEATURES, type Chat, type ChatMetaPatch, type ChatSummary, type DownloadSite, type Features, type ReplyUsage, type RunStory } from '../shared/api'
import { nextDecisionId, type Decision } from '../shared/decisions'
import type { ProofRules } from '../shared/workflow'
import type { WindowState } from './windowState'

/** Plotter's files, all under its own user-data folder. */
const root = (): string => app.getPath('userData')
const chatsDir = (): string => join(root(), 'chats')

// ---- secrets (tokens): encrypted with the OS keychain (DPAPI on Windows) ----

const secretsPath = (): string => join(root(), 'session.bin')

export function readSecrets<T>(): T | null {
  if (!existsSync(secretsPath())) return null
  try {
    const raw = readFileSync(secretsPath())
    return JSON.parse(safeStorage.decryptString(raw)) as T
  } catch {
    return null
  }
}

export function writeSecrets(value: unknown): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption is not available, so Plotter will not store your sign-in.')
  mkdirSync(root(), { recursive: true })
  writeAtomic(secretsPath(), safeStorage.encryptString(JSON.stringify(value)))
}

export function clearSecrets(): void {
  rmSync(secretsPath(), { force: true })
}

// ---- settings (not secret) ----

export interface Settings {
  /** Stable per-install id sent as ext_agent_host_id. */
  hostId?: string
  welcomeSeen?: boolean
  lastModel?: string
  theme?: 'light' | 'dark'
  features?: Partial<Features>
  connectorsEnabled?: Partial<Record<'google' | 'notion', boolean>>
  /** Project folders recently sent to Claude Code, newest first. */
  ccFolders?: string[]
  /** How each type of proof is checked in followed workflows, over the defaults (PROOF_DEFAULTS). */
  proofRules?: ProofRules
  /** The window as it was left (size, place, maximized), so it opens that way. */
  window?: WindowState
  /** Analysis warnings put away, by id: the mark each had (it shows again once its mark changes). */
  analysisDismissed?: Record<string, string>
  /** Sites the user allowed to download from the browser pane without asking (Always allow in its bar), newest first. */
  downloadSites?: DownloadSite[]
}

const settingsPath = (): string => join(root(), 'settings.json')

export function readSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsPath(), 'utf8')) as Settings
  } catch {
    return {}
  }
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = { ...readSettings(), ...patch }
  mkdirSync(root(), { recursive: true })
  writeAtomic(settingsPath(), JSON.stringify(next, null, 2))
  return next
}

// ---- chats: one JSON file each ----

const safeId = (id: string): string => {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw new Error('bad chat id')
  return id
}

const summaryOf = (chat: Chat): ChatSummary => ({ id: chat.id, title: chat.title, updatedAt: chat.updatedAt, pinned: !!chat.pinned, archived: !!chat.archived, kind: chat.kind ?? 'chatgpt', ...(chat.projectId ? { projectId: chat.projectId } : {}), ...(chat.roleId ? { roleId: chat.roleId } : {}), ...(chat.team ? { teamMembers: chat.team.members, ...(chat.team.companyId ? { teamCompanyId: chat.team.companyId } : {}) } : {}), ...(chat.parentId ? { parentId: chat.parentId } : {}), ...(chat.guest?.own ? { mapper: true } : {}), ...(chat.board ? { board: chat.board.notes.length } : {}), ...(chat.workflows?.length ? { workflows: chat.workflows.length } : {}), ...(chat.needsYou ? { needsYou: chat.needsYou } : {}) })

/**
 * Each chat file's summary, kept with the size and time of the file it was read from: listing the chats (after every
 * reply, project change and more) reads only files that changed since. Every file used to be read and parsed in full,
 * and a chat can hold pictures (megabytes).
 */
const summaries = new Map<string, { mtimeMs: number; size: number; summary: ChatSummary | null }>()

export function listChats(): ChatSummary[] {
  if (!existsSync(chatsDir())) return []
  const out: ChatSummary[] = []
  const names = readdirSync(chatsDir()).filter((n) => n.endsWith('.json'))
  for (const name of summaries.keys()) if (!names.includes(name)) summaries.delete(name)
  for (const name of names) {
    const file = join(chatsDir(), name)
    let kept = summaries.get(name)
    try {
      const st = statSync(file)
      if (!kept || kept.mtimeMs !== st.mtimeMs || kept.size !== st.size) {
        let summary: ChatSummary | null = null
        try {
          summary = summaryOf(JSON.parse(readFileSync(file, 'utf8')) as Chat)
        } catch {
          // a broken file is skipped, not fatal
        }
        kept = { mtimeMs: st.mtimeMs, size: st.size, summary }
        summaries.set(name, kept)
      }
    } catch {
      continue
    }
    if (kept.summary) out.push({ ...kept.summary })
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function getChat(id: string): Chat | null {
  try {
    return oldRunCosts(oldSharedAsks(JSON.parse(readFileSync(join(chatsDir(), `${safeId(id)}.json`), 'utf8')) as Chat))
  } catch {
    return null
  }
}

/**
 * Claude Code's turns once kept the cost of their whole session so far as their own (it reports the session's total),
 * so each answer showed a running total: read now as each turn's own cost, the session's total kept beside it. A total
 * lower than the one before means a new session began. Group members are counted apart, by who answered.
 */
export function oldRunCosts(chat: Chat): Chat {
  const usageOf = (m: Chat['messages'][number]): ReplyUsage | undefined => m.cc?.usage ?? (m.speaker === 'claude' ? m.usage : undefined)
  if (!chat.messages.some((m) => { const u = usageOf(m); return u?.costUsd !== undefined && u.sessionCostUsd === undefined })) return chat
  const before = new Map<string, number>()
  const messages = chat.messages.map((m) => {
    const u = usageOf(m)
    if (u?.costUsd === undefined) return m
    const who = m.cc ? `cc:${chat.team ? (m.speaker ?? '') : ''}` : 'answer'
    if (u.sessionCostUsd !== undefined) {
      before.set(who, u.sessionCostUsd)
      return m
    }
    const total = u.costUsd
    const prev = before.get(who) ?? 0
    before.set(who, total)
    const usage: ReplyUsage = { ...u, costUsd: Math.round((total >= prev ? total - prev : total) * 1e4) / 1e4, sessionCostUsd: total }
    return m.cc?.usage ? { ...m, cc: { ...m.cc, usage } } : { ...m, usage }
  })
  return { ...chat, messages }
}

/**
 * Claude Code's log once saved its turns in a chat as the whole prompt it was sent (the chat wrapped in <plotter_chat>):
 * read now as the user's own last words with the chat folded under them, as new turns are saved.
 */
export function oldSharedAsks(chat: Chat): Chat {
  if (chat.kind !== 'claude' || !chat.parentId || !chat.messages.some((m) => m.role === 'user' && !m.from && m.text.startsWith('<plotter_chat title="'))) return chat
  const messages = chat.messages.map((m) => {
    const old = m.role === 'user' && !m.from ? /^<plotter_chat title="([^"]*)">\n([\s\S]*?)\n<\/plotter_chat>/.exec(m.text) : null
    if (!old) return m
    const lines = old[2]!.split(/\n\n(?=\[(?:You|Plotter|Workflow mapper)\] )/)
    const said = [...lines].reverse().find((l) => l.startsWith('[You] '))?.slice(6).trim() ?? ''
    return { ...m, text: said, from: { kind: 'chat' as const, chat: old[1]!, text: old[2]!, count: lines.length } }
  })
  return { ...chat, messages }
}

/** The chat file's time and size, to tell whether anyone wrote it since (null when there is none). */
export function chatStamp(id: string): string | null {
  try {
    const st = statSync(join(chatsDir(), `${safeId(id)}.json`))
    return `${st.mtimeMs}:${st.size}`
  } catch {
    return null
  }
}

export function saveChat(chat: Chat): void {
  mkdirSync(chatsDir(), { recursive: true })
  // Pin and archive are changed only through updateChatMeta; a save from the window keeps them.
  const before = getChat(chat.id)
  if (before) {
    // the project is changed through updateChatMeta too (a window holding an older copy must not undo a move)
    chat = { ...chat, pinned: before.pinned, archived: before.archived, projectId: before.projectId, needsYou: before.needsYou, ...(chat.roleId ?? before.roleId ? { roleId: chat.roleId ?? before.roleId } : {}) }
    // A Claude Code chat's session id is written by the main process; keep it.
    // (A new folder starts a new session, so then it is not carried over.)
    if (before.cc?.sessionId && chat.cc && !chat.cc.sessionId && chat.cc.folder === before.cc.folder) chat = { ...chat, cc: { ...chat.cc, sessionId: before.cc.sessionId } }
    // what a Claude Code log was last given of its Plotter chat is written by the main process too
    if (before.cc?.sharedSeenAt && chat.cc && !chat.cc.sharedSeenAt) chat = { ...chat, cc: { ...chat.cc, sharedSeenAt: before.cc.sharedSeenAt } }
    // Claude Code's answer in a Plotter chat is written by the main process: a window still holding the waiting
    // placeholder must not undo it
    const done = new Map(before.messages.filter((m) => m.speaker === 'claude' && !m.partial).map((m) => [m.id, m]))
    if (done.size) chat = { ...chat, messages: chat.messages.map((m) => (m.partial && done.has(m.id) ? done.get(m.id)! : m)) }
  }
  writeChatFile(chat)
}

/** Rename (also marks it named, so the auto-title leaves it alone), pin or archive a chat. */
export function updateChatMeta(id: string, patch: ChatMetaPatch): void {
  const chat = getChat(id)
  if (!chat) return
  if (typeof patch.title === 'string' && patch.title.trim()) {
    chat.title = patch.title.trim().slice(0, 200)
    chat.titled = true
  }
  if (typeof patch.pinned === 'boolean') chat.pinned = patch.pinned
  if (patch.projectId === null) delete chat.projectId
  else if (typeof patch.projectId === 'string' && patch.projectId) chat.projectId = patch.projectId
  if (typeof patch.archived === 'boolean') {
    chat.archived = patch.archived
    if (patch.archived) chat.pinned = false
  }
  writeChatFile(chat)
}

/** Writes a chat as given (the main process's own updates, e.g. a Claude Code reply as it streams). Compact JSON:
 * a chat can hold pictures and long outputs, and indenting it took over twice as long as the text itself. */
export function writeChatFile(chat: Chat): void {
  mkdirSync(chatsDir(), { recursive: true })
  const name = `${safeId(chat.id)}.json`
  const file = join(chatsDir(), name)
  writeAtomic(file, JSON.stringify(chat))
  try {
    const st = statSync(file)
    summaries.set(name, { mtimeMs: st.mtimeMs, size: st.size, summary: summaryOf(chat) })
  } catch {
    summaries.delete(name)
  }
}

/** A removed chat as Analysis still knows it: what it cost stays with its project, under its name. */
export interface RemovedChat {
  id: string
  title: string
  kind?: ChatSummary['kind']
  projectId?: string
  parentId?: string
  at: number
}
/** At most this many removed chats are remembered, the newest kept. */
export const REMOVED_CHATS_MAX = 2000
const removedPath = (): string => join(root(), 'removed-chats.json')
let removed: RemovedChat[] | null = null

/** The chats removed so far (read once, then kept). */
export function removedChats(): RemovedChat[] {
  if (!removed) {
    try {
      removed = existsSync(removedPath()) ? (JSON.parse(readFileSync(removedPath(), 'utf8')) as RemovedChat[]) : []
    } catch {
      removed = []
    }
  }
  return removed
}

/** Remembers chats as removed (their name, kind and project), the newest kept up to the cap. */
export function rememberRemoved(list: RemovedChat[]): void {
  const ids = new Set(list.map((c) => c.id))
  const all = [...removedChats().filter((c) => !ids.has(c.id)), ...list]
  // past the cap the oldest go, with their stories
  for (const c of all.slice(0, Math.max(0, all.length - REMOVED_CHATS_MAX))) rmSync(join(storiesDir(), `${safeId(c.id)}.json`), { force: true })
  removed = all.slice(-REMOVED_CHATS_MAX)
  writeAtomic(removedPath(), JSON.stringify(removed))
}

const storiesDir = (): string => join(root(), 'removed-chats')

/** A removed chat's story (its goal, result and steps), kept beside its cost; null when none was kept. */
export function removedStory(id: string): RunStory | null {
  try {
    return JSON.parse(readFileSync(join(storiesDir(), `${safeId(id)}.json`), 'utf8')) as RunStory
  } catch {
    return null
  }
}

/** Keeps a chat's story for after it is removed (written compact; the removed list's cap drops the oldest with it). */
export function keepStory(story: RunStory): void {
  mkdirSync(storiesDir(), { recursive: true })
  writeAtomic(join(storiesDir(), `${safeId(story.chatId)}.json`), JSON.stringify(story))
}

export function removeChat(id: string): void {
  const chat = getChat(id)
  if (chat) rememberRemoved([{ id: chat.id, title: chat.title, at: Date.now(), ...(chat.kind ? { kind: chat.kind } : {}), ...(chat.projectId ? { projectId: chat.projectId } : {}), ...(chat.parentId ? { parentId: chat.parentId } : {}) }])
  rmSync(join(chatsDir(), `${safeId(id)}.json`), { force: true })
}

// ---- features (Settings → Features) ----

export function readFeatures(): Features {
  return { ...DEFAULT_FEATURES, ...(readSettings().features ?? {}) }
}

export function updateFeatures(patch: Partial<Features>): Features {
  const clean: Partial<Features> = {}
  for (const k of Object.keys(DEFAULT_FEATURES) as (keyof Features)[]) if (typeof patch[k] === 'boolean') clean[k] = patch[k]
  const next = { ...readFeatures(), ...clean }
  updateSettings({ features: next })
  return next
}

// ---- About you: lasting facts about the user, the Decided list every chat reads ----

const aboutYouPath = (): string => join(root(), 'about-you.json')

/**
 * About you, newest last. Facts saved as memories (memories.json, by chats before About you, or by a copy of the app
 * still running an older build) are brought in whenever that file is there, each under General, and the file goes.
 */
export function aboutYou(): Decision[] {
  let list: Decision[] = []
  try {
    list = JSON.parse(readFileSync(aboutYouPath(), 'utf8')) as Decision[]
  } catch {
    // none yet
  }
  const old = join(root(), 'memories.json')
  if (!existsSync(old)) return list
  let memories: unknown = []
  try {
    memories = JSON.parse(readFileSync(old, 'utf8'))
  } catch {
    // unreadable: dropped with the file
  }
  const merged = memoriesToAboutYou(Array.isArray(memories) ? memories : [], list)
  setAboutYou(merged)
  rmSync(old, { force: true })
  return merged
}

/** About you with saved memories added, each once, under General. */
export function memoriesToAboutYou(memories: { text?: unknown; at?: unknown }[], list: Decision[] = []): Decision[] {
  const out = [...list]
  for (const m of memories) {
    const text = typeof m?.text === 'string' ? m.text.trim().slice(0, 300) : ''
    if (!text || out.some((d) => d.text.toLowerCase() === text.toLowerCase())) continue
    out.push({ id: nextDecisionId(out, 'you'), topic: 'General', text, at: typeof m.at === 'number' ? m.at : Date.now(), by: 'chat' })
  }
  return out
}

export function setAboutYou(list: Decision[]): Decision[] {
  mkdirSync(root(), { recursive: true })
  writeAtomic(aboutYouPath(), JSON.stringify(list.slice(-200)))
  return list
}

// ---- connector credentials and tokens: encrypted like the sign-in ----

const connectorsPath = (): string => join(root(), 'connectors.bin')

export function readConnectorSecrets<T>(): T | null {
  if (!existsSync(connectorsPath())) return null
  try {
    return JSON.parse(safeStorage.decryptString(readFileSync(connectorsPath()))) as T
  } catch {
    return null
  }
}

export function writeConnectorSecrets(value: unknown): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption is not available, so Plotter will not store connector sign-ins.')
  mkdirSync(root(), { recursive: true })
  writeAtomic(connectorsPath(), safeStorage.encryptString(JSON.stringify(value)))
}
