/**
 * What was decided, kept for the user to see (the Decided panel): one list, in three places. About you holds lasting
 * facts about the user, read by every chat; a project's list is shared by every chat in it; a chat outside a project
 * keeps its own. A reply notes what it settled in a block at its end that Plotter reads and hides (no extra model
 * call); the user can edit, remove and add. The model reads the lists back with each message, capped, so it builds on
 * what was decided (the user's edits are the truth). Ids say where a decision lives: y (about you), p (project),
 * d (chat).
 */

export interface Decision {
  id: string
  /** A short group (Platform, Art, Money): the panel groups by it. */
  topic: string
  text: string
  why?: string
  at: number
  /** The message it was decided in (the panel jumps to it). */
  msgId?: string
  /** chat: noted by the reply; you: added or edited by the user. */
  by: 'chat' | 'you'
  /** What it said before a later decision changed it. */
  was?: string
  /** In a list shared by chats (a project's, About you): the chat it was decided in. */
  chatId?: string
}

export type DecidedScope = 'you' | 'project' | 'chat'
const PREFIX: Record<DecidedScope, string> = { you: 'y', project: 'p', chat: 'd' }

/** At most this many of a project's or chat's list go back to the model with each message (the newest). */
export const DECIDED_CAP = 40
/** About you goes back as its newest facts up to this many characters (it grows over every chat). */
export const ABOUT_YOU_CAP = 2500
/** A list keeps at most this many (the oldest go). */
const KEEP = 200

export type DecidedItem = { topic?: string; text?: string; why?: string; replaces?: string; undo?: string; about?: 'you' }

const DECIDED_BLOCK = /```[ \t]*decided[ \t]*\n([\s\S]*?)(```|$)/i

/** The decisions a reply noted, from its decided block. */
export function decidedIn(text: string): DecidedItem[] {
  const m = DECIDED_BLOCK.exec(text)
  if (!m) return []
  try {
    const list = JSON.parse(m[1]!.trim()) as unknown
    const arr = Array.isArray(list) ? list : [list]
    return arr
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x) => {
        const s = (k: string, max: number): string | undefined => (typeof x[k] === 'string' && (x[k] as string).trim() ? (x[k] as string).trim().slice(0, max) : undefined)
        const item: DecidedItem = {}
        const topic = s('topic', 40)
        const text = s('text', 300)
        const why = s('why', 200)
        const replaces = s('replaces', 12)
        const undo = s('undo', 12)
        if (topic) item.topic = topic
        if (text) item.text = text
        if (why) item.why = why
        if (replaces) item.replaces = replaces
        if (undo) item.undo = undo
        if (x['about'] === 'you') item.about = 'you'
        return item
      })
      .slice(0, 12)
  } catch {
    return []
  }
}

/** The next free id in a list, by where it lives. */
export const nextDecisionId = (list: Decision[], scope: DecidedScope = 'chat'): string => {
  const pre = PREFIX[scope]
  return `${pre}${list.reduce((n, d) => Math.max(n, Number(new RegExp(`^${pre}(\\d+)$`).exec(d.id)?.[1] ?? 0)), 0) + 1}`
}

/** Where each of a reply's items goes: by the id it changes, else About you for facts about the user, else the project when the chat is in one. */
export function routeDecided(items: DecidedItem[], inProject: boolean): Record<DecidedScope, DecidedItem[]> {
  const out: Record<DecidedScope, DecidedItem[]> = { you: [], project: [], chat: [] }
  for (const it of items) {
    const ref = (it.undo ?? it.replaces ?? '').charAt(0)
    const scope: DecidedScope = ref === 'y' ? 'you' : ref === 'p' ? 'project' : ref === 'd' ? 'chat' : it.about === 'you' ? 'you' : inProject ? 'project' : 'chat'
    out[scope].push(it)
  }
  return out
}

/** The list with a reply's decisions put in: new ones added, changed ones updated (keeping what they said), undone ones gone. */
export function applyDecided(list: Decision[], items: DecidedItem[], msgId: string | undefined, now: number, scope: DecidedScope = 'chat', chatId?: string): { list: Decision[]; fresh: string[] } {
  const from = { ...(msgId ? { msgId } : {}), ...(chatId && scope !== 'chat' ? { chatId } : {}) }
  let out = [...list]
  const fresh: string[] = []
  for (const it of items) {
    if (it.undo) {
      out = out.filter((d) => d.id !== it.undo)
      continue
    }
    if (!it.text) continue
    const old = it.replaces ? out.find((d) => d.id === it.replaces) : undefined
    if (old) {
      out = out.map((d) => (d.id === old.id ? { ...d, text: it.text!, ...(it.topic ? { topic: it.topic } : {}), ...(it.why ? { why: it.why } : {}), was: old.text, at: now, by: 'chat', ...from } : d))
      fresh.push(old.id)
      continue
    }
    // the same decision noted again: nothing new
    if (out.some((d) => d.text.toLowerCase() === it.text!.toLowerCase())) continue
    const d: Decision = { id: nextDecisionId(out, scope), topic: it.topic || 'Other', text: it.text, ...(it.why ? { why: it.why } : {}), at: now, by: 'chat', ...from }
    out.push(d)
    fresh.push(d.id)
  }
  return { list: out.slice(-KEEP), fresh }
}

const line = (d: Decision): string => `- ${d.id} | ${d.topic} | ${d.text}${d.by === 'you' ? ' (the user)' : ''}`

/** About you as the model reads it: the newest facts up to ABOUT_YOU_CAP characters. */
function aboutYouShown(list: Decision[]): Decision[] {
  const out: Decision[] = []
  let used = 0
  for (const d of [...list].reverse()) {
    if (used + d.text.length > ABOUT_YOU_CAP) break
    out.unshift(d)
    used += d.text.length + 16
  }
  return out
}

/**
 * The lists as the model reads them (each its newest, capped), after the conversation: what it knows about the user,
 * what the project decided, and what this chat decided on its own (before it joined a project, or outside one).
 */
export function decidedNote(lists: { you?: Decision[]; project?: Decision[]; projectName?: string; chat?: Decision[] }): string {
  const parts: string[] = []
  const block = (list: Decision[] | undefined, head: string, cap: (l: Decision[]) => Decision[]): void => {
    if (!list?.length) return
    const shown = cap(list)
    parts.push(`${head}${list.length > shown.length ? ` (the newest ${shown.length} of ${list.length})` : ''}:\n${shown.map(line).join('\n')}`)
  }
  block(lists.you, 'About the user (lasting facts, from every chat)', aboutYouShown)
  block(lists.project, `Decided in the project${lists.projectName ? ` "${lists.projectName}"` : ''} (every chat in it shares this list)`, (l) => l.slice(-DECIDED_CAP))
  block(lists.chat, lists.project ? 'Decided in this chat before it joined the project' : 'Decided so far in this chat', (l) => l.slice(-DECIDED_CAP))
  if (!parts.length) return ''
  return `What was decided (id | topic | decision), shown to the user in the Decided panel; they may have edited it, so it is the truth:\n${parts.join('\n\n')}`
}

/** Topics in the order they first came up, each with its decisions. */
export function byTopic(list: Decision[]): { topic: string; items: Decision[] }[] {
  const groups = new Map<string, Decision[]>()
  for (const d of list) groups.set(d.topic, [...(groups.get(d.topic) ?? []), d])
  return [...groups.entries()].map(([topic, items]) => ({ topic, items }))
}
