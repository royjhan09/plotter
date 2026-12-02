/**
 * A chat's brainstorm board: the user's brain dump as short notes, clustered by theme, with links between related
 * ones. While Brainstorm is on, each reply notes the ideas in the user's message in a block at its end that Plotter
 * reads and hides (no extra model call); the user can add, change, move and remove notes. The model reads the board
 * back (capped) so it reuses themes and links new notes to old ones.
 */

export interface BoardNote {
  id: string
  /** The idea, short, in the user's own words. */
  text: string
  /** The cluster it belongs to. */
  theme: string
  /** Notes it relates to. */
  links?: string[]
  /** The message it came from (the board jumps to it). */
  msgId?: string
  at: number
  /** chat: noted from a message; you: added or changed by hand. */
  by: 'chat' | 'you'
}

export interface Board {
  /** Messages are captured onto the board while this is on. */
  on: boolean
  notes: BoardNote[]
}

/** At most this many notes go back to the model with each message (the newest). */
export const BOARD_CAP = 80

export type BoardItem = { id?: string; text?: string; theme?: string; links?: string[]; undo?: string }

const BOARD_BLOCK = /```[ \t]*board[ \t]*\n([\s\S]*?)(```|$)/i

/** The notes a reply took from the user's message, from its board block. */
export function boardIn(text: string): BoardItem[] {
  const m = BOARD_BLOCK.exec(text)
  if (!m) return []
  try {
    const list = JSON.parse(m[1]!.trim()) as unknown
    const arr = Array.isArray(list) ? list : [list]
    return arr
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x) => {
        const s = (k: string, max: number): string | undefined => (typeof x[k] === 'string' && (x[k] as string).trim() ? (x[k] as string).trim().slice(0, max) : undefined)
        const item: BoardItem = {}
        const id = s('id', 12)
        const text = s('text', 160)
        const theme = s('theme', 40)
        const undo = s('undo', 12)
        if (id) item.id = id
        if (text) item.text = text
        if (theme) item.theme = theme
        if (undo) item.undo = undo
        if (Array.isArray(x['links'])) item.links = (x['links'] as unknown[]).map(String).slice(0, 6)
        return item
      })
      .slice(0, 30)
  } catch {
    return []
  }
}

export const nextNoteId = (notes: BoardNote[]): string => `n${notes.reduce((n, d) => Math.max(n, Number(/^n(\d+)$/.exec(d.id)?.[1] ?? 0)), 0) + 1}`

/** The notes with a reply's put in: new ones added (links to notes that exist), changed ones updated, undone ones gone. */
export function applyBoard(notes: BoardNote[], items: BoardItem[], msgId: string | undefined, now: number): { notes: BoardNote[]; fresh: string[] } {
  let out = [...notes]
  const fresh: string[] = []
  for (const it of items) {
    if (it.undo) {
      out = out.filter((n) => n.id !== it.undo).map((n) => (n.links?.includes(it.undo!) ? { ...n, links: n.links.filter((l) => l !== it.undo) } : n))
      continue
    }
    const known = (ids?: string[]): string[] | undefined => {
      const ok = (ids ?? []).filter((l) => out.some((n) => n.id === l))
      return ok.length ? ok : undefined
    }
    const old = it.id ? out.find((n) => n.id === it.id) : undefined
    if (old) {
      const links = known(it.links)
      out = out.map((n) => (n.id === old.id ? { ...n, ...(it.text ? { text: it.text } : {}), ...(it.theme ? { theme: it.theme } : {}), ...(links ? { links } : {}) } : n))
      fresh.push(old.id)
      continue
    }
    if (!it.text || out.some((n) => n.text.toLowerCase() === it.text!.toLowerCase())) continue
    const links = known(it.links)
    const n: BoardNote = { id: nextNoteId(out), text: it.text, theme: it.theme || 'Loose thoughts', at: now, by: 'chat', ...(links ? { links } : {}), ...(msgId ? { msgId } : {}) }
    out.push(n)
    fresh.push(n.id)
  }
  return { notes: out, fresh }
}

/** How a reply notes the user's brain dump (sent only while Brainstorm is on; stable, so it is cached). */
export const BRAINSTORM_NOTE = `Brainstorm is on in this chat: the user is dumping thoughts, and a board beside the chat shows them as short notes clustered by theme. Reply briefly (one to three sentences: reflect the gist, at most one light question or a connection they may not have seen); do not plan, judge or pick for them unless asked, and do not search the web or use tools unless they ask (it is their thoughts, not facts, that matter here). Then end your reply with a block Plotter reads and hides, as the very last thing, with every distinct idea in the user's latest message:
\`\`\`board
[{"text": "<the idea, at most 12 words, in the user's own words>", "theme": "<a short cluster name, 1 to 3 words; reuse one on the board when it fits>", "links": ["<ids of notes on the board it relates to>"]}]
\`\`\`
Only the user's own ideas, not yours. To reword or move a note: {"id": "<its id>", "text": "...", "theme": "..."}; to drop one they took back: {"undo": "<its id>"}. Nothing new in the message (a question, small talk): leave the block out.`

/** The board as the model reads it (the newest notes, capped), grouped by theme. */
export function boardNote(board: Board | undefined): string {
  if (!board?.notes.length) return 'The board is empty so far.'
  const shown = board.notes.slice(-BOARD_CAP)
  const groups = new Map<string, BoardNote[]>()
  for (const n of shown) groups.set(n.theme, [...(groups.get(n.theme) ?? []), n])
  return `The board now (id: note${board.notes.length > shown.length ? `; the newest ${shown.length} of ${board.notes.length}` : ''}):
${[...groups.entries()].map(([t, ns]) => `${t}: ${ns.map((n) => `${n.id}: ${n.text}`).join(' | ')}`).join('\n')}`
}

/** Themes in the order they came up, each with its notes. */
export function byTheme(notes: BoardNote[]): { theme: string; notes: BoardNote[] }[] {
  const groups = new Map<string, BoardNote[]>()
  for (const n of notes) groups.set(n.theme, [...(groups.get(n.theme) ?? []), n])
  return [...groups.entries()].map(([theme, ns]) => ({ theme, notes: ns }))
}
