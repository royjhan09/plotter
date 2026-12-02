/**
 * What a chat has decided, kept beside it for the user to see (the Decided panel). A reply notes what it settled in a
 * block at its end that Plotter reads and hides (no extra model call); the user can edit, remove and add. The model
 * reads the list back with each message, capped, so it builds on what was decided (the user's edits are the truth).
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
}

/** At most this many go back to the model with each message (the newest). */
export const DECIDED_CAP = 40

export type DecidedItem = { topic?: string; text?: string; why?: string; replaces?: string; undo?: string }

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
        return item
      })
      .slice(0, 12)
  } catch {
    return []
  }
}

const nextId = (list: Decision[]): string => `d${list.reduce((n, d) => Math.max(n, Number(/^d(\d+)$/.exec(d.id)?.[1] ?? 0)), 0) + 1}`

/** The list with a reply's decisions put in: new ones added, changed ones updated (keeping what they said), undone ones gone. */
export function applyDecided(list: Decision[], items: DecidedItem[], msgId: string | undefined, now: number): { list: Decision[]; fresh: string[] } {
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
      out = out.map((d) => (d.id === old.id ? { ...d, text: it.text!, ...(it.topic ? { topic: it.topic } : {}), ...(it.why ? { why: it.why } : {}), was: old.text, at: now, by: 'chat', ...(msgId ? { msgId } : {}) } : d))
      fresh.push(old.id)
      continue
    }
    // the same decision noted again: nothing new
    if (out.some((d) => d.text.toLowerCase() === it.text!.toLowerCase())) continue
    const d: Decision = { id: nextId(out), topic: it.topic || 'Other', text: it.text, ...(it.why ? { why: it.why } : {}), at: now, by: 'chat', ...(msgId ? { msgId } : {}) }
    out.push(d)
    fresh.push(d.id)
  }
  return { list: out, fresh }
}

/** The list as the model reads it (the newest, capped). */
export function decidedNote(list: Decision[] | undefined): string {
  if (!list?.length) return ''
  const shown = list.slice(-DECIDED_CAP)
  return `Decided so far in this chat (id | topic | decision), shown to the user beside the chat; they may have edited it, so it is the truth${list.length > shown.length ? ` (the newest ${shown.length} of ${list.length})` : ''}:
${shown.map((d) => `- ${d.id} | ${d.topic} | ${d.text}${d.by === 'you' ? ' (the user)' : ''}`).join('\n')}`
}

/** Topics in the order they first came up, each with its decisions. */
export function byTopic(list: Decision[]): { topic: string; items: Decision[] }[] {
  const groups = new Map<string, Decision[]>()
  for (const d of list) groups.set(d.topic, [...(groups.get(d.topic) ?? []), d])
  return [...groups.entries()].map(([topic, items]) => ({ topic, items }))
}
