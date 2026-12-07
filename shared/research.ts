/**
 * Research before building something like an existing product (a game like Meowdoku): references gathered and kept
 * (link + moment + the frames seen, never re-hosted), why the original works, ideas to make it the user's own, and
 * what it takes to make (assets to buy, the team). One per chat, the Research tab of its brainstorm (main/research.ts).
 */

/** What a reference is kept for. */
export const REF_TAGS = ['core', 'look', 'motion', 'sound', 'feel', 'hook'] as const
export type RefTag = (typeof REF_TAGS)[number]
export const REF_TAG_LABEL: Record<RefTag, string> = { core: 'Core', look: 'Look', motion: 'Motion', sound: 'Sound', feel: 'Feel', hook: 'Hook' }

export interface Reference {
  id: string
  title: string
  /** a video (played from its moment), a sound (the same, heard), a page or a picture */
  kind: 'video' | 'sound' | 'page' | 'image'
  url: string
  /** its moment in a video or sound, in seconds */
  start?: number
  end?: number
  /** saved frames (files under userData/research/files), the first one its still */
  frames: string[]
  /** what it shows, in a line */
  shows: string
  /** why it was kept */
  why: string
  tags: RefTag[]
  /** the site's name (YouTube, itch.io) */
  site?: string
  /** the product it is about, when it is not the one researched (an unrelated product worth borrowing from) */
  from?: string
  at: number
}

/** A point of the analysis, backed by references (their ids). */
export interface ResearchPoint {
  text: string
  refs?: string[]
}

export const WHY_PARTS = ['core', 'feel', 'hooks', 'appeal', 'lacks'] as const
export type WhyPart = (typeof WHY_PARTS)[number]
export const WHY_LABEL: Record<WhyPart, string> = { core: 'Core', feel: 'Feel', hooks: 'Hooks', appeal: 'Appeal', lacks: 'What it lacks' }

export type IdeaPick = 'take' | 'maybe' | 'skip'

/** A way to make it the user's own: a new rule, a different system, a sound, a look. */
export interface ResearchIdea {
  id: string
  title: string
  text: string
  kind?: 'rule' | 'system' | 'sound' | 'look' | 'other'
  refs?: string[]
  /** the AI's own pick, and the user's */
  ai?: IdeaPick
  pick?: IdeaPick
}

/** An asset to buy, found on an asset store (buying stays the user's). */
export interface ResearchAsset {
  id: string
  title: string
  store: string
  url: string
  price?: string
  licence?: string
  /** the picture from its page (a web link) */
  picture?: string
  why?: string
}

/** A role the project needs: one the user has, or one to make (with its skills), or a tool to find. */
export interface ResearchRole {
  name: string
  why: string
  /** they have this role already */
  have?: boolean
  skills?: string[]
  tools?: string[]
}

export interface Research {
  id: string
  chatId: string
  projectId?: string
  /** what is researched (the product it is like) */
  title: string
  refs: Reference[]
  why: Partial<Record<WhyPart, ResearchPoint[]>>
  ideas: ResearchIdea[]
  assets: ResearchAsset[]
  team: ResearchRole[]
  createdAt: number
  updatedAt: number
}

/** Caps: a research is a board to read, not a dump. */
export const RESEARCH_CAP = { refs: 40, points: 8, ideas: 12, assets: 12, team: 8 }

/** text kept to n characters: a longer one is cut at a word where it can be, with an ellipsis, never mid-word */
const clip = (v: unknown, n: number): string => {
  if (typeof v !== 'string') return ''
  const t = v.trim()
  if (t.length <= n) return t
  const cut = t.slice(0, n - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > n * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.—-]+$/, '')}…`
}
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const words = (v: unknown, n: number, max = 80): string[] => list(v).map((x) => clip(x, max)).filter(Boolean).slice(0, n)
const PICKS: IdeaPick[] = ['take', 'maybe', 'skip']
const pickOf = (v: unknown): IdeaPick | undefined => (PICKS.includes(v as IdeaPick) ? (v as IdeaPick) : undefined)

export function newResearch(id: string, chatId: string, title: string, now: number, projectId?: string): Research {
  return { id, chatId, ...(projectId ? { projectId } : {}), title: clip(title, 80) || 'Research', refs: [], why: {}, ideas: [], assets: [], team: [], createdAt: now, updatedAt: now }
}

/** A YouTube video's id, from any of its links (watch, short, youtu.be, embed). */
export function youtubeId(url: string): string | null {
  const m = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url)
  return m ? m[1]! : null
}

/**
 * The player a video or sound reference plays in (YouTube only; others open in the browser pane): bare, with none of
 * YouTube's own controls, starting at its moment and stopping at its end; the card's own controls drive it through its
 * messages (enablejsapi), so only the moment is ever shown.
 */
export function embedUrl(r: Pick<Reference, 'url' | 'start' | 'end'>): string | null {
  const id = youtubeId(r.url)
  if (!id) return null
  const q = new URLSearchParams({ autoplay: '1', controls: '0', disablekb: '1', fs: '0', iv_load_policy: '3', playsinline: '1', rel: '0', modestbranding: '1', enablejsapi: '1' })
  if (r.start) q.set('start', String(Math.floor(r.start)))
  if (r.end && r.end > (r.start ?? 0)) q.set('end', String(Math.ceil(r.end)))
  return `https://www.youtube-nocookie.com/embed/${id}?${q.toString()}`
}

/** The link that opens the source at its moment (a YouTube link takes t=). */
export function momentUrl(r: Pick<Reference, 'url' | 'start'>): string {
  if (!r.start || !youtubeId(r.url)) return r.url
  try {
    const u = new URL(r.url)
    u.searchParams.set('t', `${r.start}s`)
    return u.toString()
  } catch {
    return r.url
  }
}

/** m:ss for a moment. */
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** A reference as the AI sent it, cleaned; null when it has no link or no title. */
/** how long a moment kept with only its start plays */
const MOMENT_SECONDS = 12

export function cleanRef(raw: Record<string, unknown>, id: string, now: number): Reference | null {
  const url = clip(raw['url'], 600)
  const title = clip(raw['title'], 100)
  if (!/^https?:\/\//i.test(url) || !title) return null
  const kinds: Reference['kind'][] = ['video', 'sound', 'page', 'image']
  const kind = kinds.includes(raw['kind'] as Reference['kind']) ? (raw['kind'] as Reference['kind']) : youtubeId(url) ? 'video' : 'page'
  const start = num(raw['start'])
  const given = num(raw['end'])
  // a moment kept with only its start plays a short clip, never the rest of the video
  const end = given !== undefined && given > (start ?? 0) ? given : start !== undefined && (kind === 'video' || kind === 'sound') ? start + MOMENT_SECONDS : undefined
  const tags = list(raw['tags']).filter((t): t is RefTag => REF_TAGS.includes(t as RefTag))
  const site = clip(raw['site'], 40) || (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, '')
    } catch {
      return ''
    }
  })()
  const from = clip(raw['from'], 60)
  return {
    id,
    title,
    kind,
    url,
    ...(start !== undefined ? { start } : {}),
    ...(end !== undefined ? { end } : {}),
    frames: [],
    shows: clip(raw['shows'], 240),
    why: clip(raw['why'], 240),
    tags: tags.length ? [...new Set(tags)] : ['core'],
    ...(site ? { site } : {}),
    ...(from ? { from } : {}),
    at: now
  }
}

/** The same source at the same moment (within 3 s) is the same reference. */
const sameRef = (a: Reference, b: Reference): boolean => a.url.replace(/[?&]t=\d+s?/, '') === b.url.replace(/[?&]t=\d+s?/, '') && Math.abs((a.start ?? 0) - (b.start ?? 0)) <= 3

/** Keeps a reference: the same one again replaces it (keeping its frames when it brings none); capped, newest kept. */
export function keepRef(r: Research, ref: Reference, now: number): { research: Research; ref: Reference } {
  const before = r.refs.find((x) => sameRef(x, ref))
  const kept: Reference = before ? { ...ref, id: before.id, frames: ref.frames.length ? ref.frames : before.frames } : ref
  const refs = before ? r.refs.map((x) => (x.id === before.id ? kept : x)) : [...r.refs, kept].slice(-RESEARCH_CAP.refs)
  return { research: { ...r, refs, updatedAt: now }, ref: kept }
}

/** The next free id with a prefix (r1, i3, a2). */
export function nextId(ids: string[], prefix: string): string {
  let n = 1
  for (const id of ids) {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(id)
    if (m) n = Math.max(n, Number(m[1]) + 1)
  }
  return `${prefix}${n}`
}

/**
 * Writes the sections the AI sent (only those it sent: a section left out stays as it was). Refs named in points and
 * ideas must be kept references; the user's picks on ideas are kept when an idea comes again by its id or title.
 */
export function applyResearch(r: Research, patch: Record<string, unknown>, now: number): Research {
  const known = new Set(r.refs.map((x) => x.id))
  const refsOf = (v: unknown): string[] | undefined => {
    const ids = words(v, 6, 12).filter((id) => known.has(id))
    return ids.length ? ids : undefined
  }
  const point = (p: unknown): ResearchPoint | null => {
    const o = (typeof p === 'string' ? { text: p } : p) as Record<string, unknown> | null
    const text = clip(o?.['text'], 400)
    const refs = refsOf(o?.['refs'])
    return text ? { text, ...(refs ? { refs } : {}) } : null
  }
  let next: Research = { ...r, updatedAt: now }
  const title = clip(patch['title'], 80)
  if (title) next.title = title
  const why = patch['why'] as Record<string, unknown> | undefined
  if (why && typeof why === 'object') {
    const w = { ...next.why }
    for (const part of WHY_PARTS) if (part in why) w[part] = list(why[part]).map(point).filter((p): p is ResearchPoint => !!p).slice(0, RESEARCH_CAP.points)
    next = { ...next, why: w }
  }
  if ('ideas' in patch) {
    const ideas: ResearchIdea[] = []
    for (const raw of list(patch['ideas']).slice(0, RESEARCH_CAP.ideas)) {
      const o = raw as Record<string, unknown>
      const title = clip(o?.['title'], 80)
      if (!title) continue
      const before = r.ideas.find((x) => x.id === o['id'] || x.title.toLowerCase() === title.toLowerCase())
      const kinds = ['rule', 'system', 'sound', 'look', 'other']
      const refs = refsOf(o['refs'])
      const ai = pickOf(o['ai'])
      ideas.push({
        id: before?.id ?? nextId([...r.ideas, ...ideas].map((x) => x.id), 'i'),
        title,
        text: clip(o['text'], 400),
        ...(kinds.includes(o['kind'] as string) ? { kind: o['kind'] as ResearchIdea['kind'] } : {}),
        ...(refs ? { refs } : {}),
        ...(ai ? { ai } : {}),
        ...(before?.pick ? { pick: before.pick } : {})
      })
    }
    next = { ...next, ideas }
  }
  if ('assets' in patch) {
    const assets: ResearchAsset[] = []
    for (const raw of list(patch['assets']).slice(0, RESEARCH_CAP.assets)) {
      const o = raw as Record<string, unknown>
      const title = clip(o?.['title'], 100)
      const url = clip(o?.['url'], 600)
      if (!title || !/^https?:\/\//i.test(url)) continue
      const picture = clip(o['picture'], 600)
      const opt = (k: string, n: number): Record<string, string> => (clip(o[k], n) ? { [k]: clip(o[k], n) } : {})
      assets.push({ id: nextId(assets.map((x) => x.id), 'a'), title, url, store: clip(o['store'], 40) || 'Store', ...opt('price', 30), ...opt('licence', 120), ...(/^https:\/\//i.test(picture) ? { picture } : {}), ...opt('why', 200) })
    }
    next = { ...next, assets }
  }
  if ('team' in patch) {
    const team: ResearchRole[] = []
    for (const raw of list(patch['team']).slice(0, RESEARCH_CAP.team)) {
      const o = raw as Record<string, unknown>
      const name = clip(o?.['name'], 60)
      if (!name) continue
      const skills = words(o['skills'], 6, 60)
      const tools = words(o['tools'], 6, 60)
      team.push({ name, why: clip(o['why'], 240), ...(o['have'] === true ? { have: true } : {}), ...(skills.length ? { skills } : {}), ...(tools.length ? { tools } : {}) })
    }
    next = { ...next, team }
  }
  // what the user picked in the chat (an Ask card's answers), set as they said, never toggled
  const picks = new Map<string, IdeaPick>()
  for (const raw of list(patch['picks'])) {
    const o = raw as Record<string, unknown> | null
    const pick = o?.['pick'] as IdeaPick
    if (typeof o?.['id'] === 'string' && (pick === 'take' || pick === 'maybe' || pick === 'skip')) picks.set(o['id'], pick)
  }
  if (picks.size) next = { ...next, ideas: next.ideas.map((x) => (picks.has(x.id) ? { ...x, pick: picks.get(x.id)! } : x)) }
  return next
}

/** The user's pick on an idea (take, maybe, skip; the same again clears it). */
export function pickIdea(r: Research, ideaId: string, pick: IdeaPick, now: number): Research {
  return { ...r, ideas: r.ideas.map((x) => (x.id === ideaId ? (x.pick === pick ? (({ pick: _, ...rest }) => rest)(x) : { ...x, pick }) : x)), updatedAt: now }
}

/** How full each tab is, for its count. */
export function researchCounts(r: Research | null): { refs: number; why: number; ideas: number; made: number } {
  if (!r) return { refs: 0, why: 0, ideas: 0, made: 0 }
  return { refs: r.refs.length, why: WHY_PARTS.reduce((n, p) => n + (r.why[p]?.length ?? 0), 0), ideas: r.ideas.length, made: r.assets.length + r.team.length }
}

/** The research as the AI reads it on its next reply: short lines, refs by id, the user's picks. */
export function researchNote(r: Research): string {
  const lines = [`Research "${r.title}" (refs ${r.refs.length}, ideas ${r.ideas.length}, assets ${r.assets.length}, team ${r.team.length}).`]
  if (r.refs.length) lines.push('References:', ...r.refs.map((x) => `- ${x.id} [${x.tags.join(',')}] ${x.title}${x.start !== undefined ? ` @${clock(x.start)}` : ''}: ${x.shows || x.why}`))
  for (const p of WHY_PARTS) if (r.why[p]?.length) lines.push(`${WHY_LABEL[p]}:`, ...r.why[p]!.map((x) => `- ${x.text}${x.refs ? ` (${x.refs.join(', ')})` : ''}`))
  if (r.ideas.length) lines.push('Ideas (the user’s pick, if any):', ...r.ideas.map((x) => `- ${x.id} ${x.title}${x.pick ? ` [user: ${x.pick}]` : ''}: ${x.text}`))
  if (r.assets.length) lines.push('Assets:', ...r.assets.map((x) => `- ${x.title} (${x.store}${x.price ? `, ${x.price}` : ''})`))
  if (r.team.length) lines.push('Team:', ...r.team.map((x) => `- ${x.name}${x.have ? ' (have)' : ''}: ${x.why}`))
  return lines.join('\n')
}
