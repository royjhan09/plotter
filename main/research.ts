import { app, nativeImage } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeAtomic } from './files'
import { researchChanged } from './appEvents'
import { getChat } from './store'
import { seenPicture } from './seen'
import { BROWSER_UA, isPublic, pagePictures } from './webPictures'
import type { LocalTool } from './openai'
import { applyResearch, cleanRef, keepRef, newResearch, nextId, pickIdea, researchNote, type IdeaPick, type Reference, type Research } from '../shared/research'

/**
 * Research on disk: one JSON file per chat's research under userData/research, the frames its references keep under
 * research/files (small JPEGs, stored once by their hash). References keep the source's link and moment, never the
 * video or sound itself.
 */

const dir = (): string => join(app.getPath('userData'), 'research')
const filesDir = (): string => join(dir(), 'files')
const safe = (id: string): string => id.replace(/[^\w-]/g, '')
const fileOf = (id: string): string => join(dir(), `${safe(id)}.json`)

/** Every research, read once and kept (a handful of small files; written only through here). */
let cache: Map<string, Research> | null = null
function all(): Map<string, Research> {
  if (cache) return cache
  cache = new Map()
  if (existsSync(dir()))
    for (const f of readdirSync(dir()).filter((x) => x.endsWith('.json'))) {
      try {
        const r = JSON.parse(readFileSync(join(dir(), f), 'utf8')) as Research
        if (r?.id && Array.isArray(r.refs)) cache.set(r.id, r)
      } catch {
        // a broken file is left alone
      }
    }
  return cache
}

export const getResearch = (id: string): Research | null => all().get(id) ?? null

/** The chat's research (one per chat), or null. */
export const researchOf = (chatId: string): Research | null => [...all().values()].find((r) => r.chatId === chatId) ?? null

/** Every research, newest first (a project's page lists those of its chats). */
export const allResearch = (): Research[] => [...all().values()].sort((a, b) => b.updatedAt - a.updatedAt)

function save(r: Research): Research {
  mkdirSync(dir(), { recursive: true })
  const projectId = getChat(r.chatId)?.projectId
  const next = projectId ? { ...r, projectId } : r
  writeAtomic(fileOf(next.id), JSON.stringify(next))
  all().set(next.id, next)
  researchChanged(next.id, next.chatId)
  return next
}

/** The chat's research, made when there is none yet. */
function ensure(chatId: string, title: string): Research {
  return researchOf(chatId) ?? newResearch(`x${Date.now().toString(36)}`, chatId, title || getChat(chatId)?.title || 'Research', Date.now())
}

/** A picture saved small (480 px wide JPEG) under research/files by its hash; null when it cannot be read. */
function keepImage(source: Electron.NativeImage): string | null {
  let img = source
  if (img.isEmpty()) return null
  if (img.getSize().width > 480) img = img.resize({ width: 480 })
  const jpg = img.toJPEG(78)
  const name = `${createHash('sha1').update(jpg).digest('hex').slice(0, 16)}.jpg`
  mkdirSync(filesDir(), { recursive: true })
  const path = join(filesDir(), name)
  if (!existsSync(path)) writeAtomic(path, jpg)
  return name
}

/** A frame the AI saw, kept; null when it is gone. */
function keepFrame(id: string): string | null {
  const pic = seenPicture(id)
  return pic ? keepImage(nativeImage.createFromDataURL(pic.data)) : null
}

/** The page's own preview picture (what it shows when shared: og:image and the like), kept as a still; null when it
 *  has none or it cannot be read. No model call. */
async function pageStill(url: string): Promise<string | null> {
  try {
    const page = await pagePictures(url)
    const pic = page.pictures.find((p) => p.main) ?? page.pictures[0]
    if (!pic) return null
    const at = new URL(pic.url)
    if (!isPublic(at)) return null
    const res = await fetch(at, { headers: { 'User-Agent': BROWSER_UA, Accept: 'image/*' }, signal: AbortSignal.timeout(12000) })
    if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/') || Number(res.headers.get('content-length') ?? 0) > 8e6) return null
    return keepImage(nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer())))
  } catch {
    return null
  }
}

/** References kept with no frame (a store page, a review, a clip the AI never looked at) get their page's preview
 *  picture after the reply moves on, one at a time; one that cannot be had stays as it was. */
async function fillStills(id: string, refIds: string[]): Promise<void> {
  for (const refId of refIds.slice(0, 8)) {
    const url = getResearch(id)?.refs.find((x) => x.id === refId)?.url
    const still = url ? await pageStill(url) : null
    const r = getResearch(id)
    if (!still || !r) continue
    if (!r.refs.some((x) => x.id === refId && !x.frames.length)) continue
    save({ ...r, refs: r.refs.map((x) => (x.id === refId ? { ...x, frames: [still] } : x)) })
  }
}

/** A kept frame as a data URL, for a reference card's still. */
export function researchStill(name: string): string | null {
  if (!/^[a-f0-9]{16}\.jpg$/.test(name)) return null
  try {
    return `data:image/jpeg;base64,${readFileSync(join(filesDir(), name)).toString('base64')}`
  } catch {
    return null
  }
}

/** The user's pick on an idea (Make it yours). */
export function pickResearchIdea(id: string, ideaId: string, pick: IdeaPick): Research | null {
  const r = getResearch(id)
  return r ? save(pickIdea(r, ideaId, pick, Date.now())) : null
}

/** Takes a reference out of its research (its frames stay on disk for other references that share them). */
export function removeReference(id: string, refId: string): Research | null {
  const r = getResearch(id)
  return r ? save({ ...r, refs: r.refs.filter((x) => x.id !== refId), updatedAt: Date.now() }) : null
}

/** Every kept reference, newest first, with the research it belongs to (the References page). */
export function allReferences(): { ref: Reference; researchId: string; research: string; chatId: string }[] {
  return allResearch()
    .flatMap((r) => r.refs.map((ref) => ({ ref, researchId: r.id, research: r.title, chatId: r.chatId })))
    .sort((a, b) => b.ref.at - a.ref.at)
    .slice(0, 400)
}

/** What a research method gets when it opens: the chat's research as it stands. */
export function researchBrief(chatId: string): string {
  const r = researchOf(chatId)
  return r ? `\n\nThis chat's research so far (add to it; the user's picks stand):\n${researchNote(r)}` : '\n\nThis chat has no research yet.'
}

const REF_ITEM = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    url: { type: 'string', description: 'The source: the video, page or sound' },
    kind: { type: 'string', enum: ['video', 'sound', 'page', 'image'] },
    start: { type: 'number', description: 'Its moment in a video or sound, seconds' },
    end: { type: 'number' },
    frames: { type: 'array', items: { type: 'string' }, description: 'Ids of frames you were shown (f3) that show it' },
    shows: { type: 'string', description: 'What it shows, in a line' },
    why: { type: 'string', description: 'Why it is worth keeping, in a line' },
    tags: { type: 'array', items: { type: 'string', enum: ['core', 'look', 'motion', 'sound', 'feel', 'hook'] } },
    from: { type: 'string', description: 'The product it is from, when not the one researched' }
  },
  required: ['title', 'url', 'shows', 'why', 'tags']
}

const POINTS = { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, refs: { type: 'array', items: { type: 'string' } } }, required: ['text'] } }

export function researchTools(chatId: string): LocalTool[] {
  return [
    {
      name: 'research_keep',
      description: 'Keep references in the chat’s research (shown as cards that play their moment when clicked): each a source with its moment, the frames you saw of it, what it shows, why and its tags. Several at once.',
      parameters: { type: 'object', properties: { research: { type: 'string', description: 'What is researched (the product), the first time' }, refs: { type: 'array', items: REF_ITEM } }, required: ['refs'] },
      label: (a) => `Keeping ${Array.isArray(a['refs']) && a['refs'].length > 1 ? `${a['refs'].length} references` : 'a reference'}…`,
      run: async (args) => {
        let r = ensure(chatId, String(args['research'] ?? ''))
        const kept: string[] = []
        const lost: string[] = []
        for (const raw of (Array.isArray(args['refs']) ? args['refs'] : []).slice(0, 12) as Record<string, unknown>[]) {
          const ref = cleanRef(raw, nextId(r.refs.map((x) => x.id), 'r'), Date.now())
          if (!ref) continue
          const frames: string[] = []
          for (const f of (Array.isArray(raw['frames']) ? raw['frames'] : []).slice(0, 4)) {
            const name = keepFrame(String(f))
            if (name) frames.push(name)
            else lost.push(String(f))
          }
          const out = keepRef(r, { ...ref, frames }, Date.now())
          r = out.research
          kept.push(out.ref.id)
        }
        if (!kept.length) return { output: JSON.stringify({ error: 'Nothing kept: each reference needs a title and a web link.' }) }
        r = save(r)
        const bare = r.refs.filter((x) => kept.includes(x.id) && !x.frames.length).map((x) => x.id)
        if (bare.length) void fillStills(r.id, bare)
        return {
          output: JSON.stringify({ kept, total: r.refs.length, ...(lost.length ? { framesGone: lost } : {}) }),
          run: { kind: 'research', title: `Kept ${kept.length} reference${kept.length === 1 ? '' : 's'}`, output: r.title, code: chatId }
        }
      }
    },
    {
      name: 'research_save',
      description: "Write sections of the chat's research board: why the original works (core, feel, hooks, appeal, lacks; each point with the refs that show it), ideas to make it the user's own (each with your pick: take, maybe, skip), assets to buy, the team, and the user's picks once they chose (picks: idea id and take, maybe or skip). Send only the sections you write: the others stay as they are.",
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'What is researched' },
          why: { type: 'object', properties: { core: POINTS, feel: POINTS, hooks: POINTS, appeal: POINTS, lacks: POINTS } },
          ideas: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' }, kind: { type: 'string', enum: ['rule', 'system', 'sound', 'look', 'other'] }, refs: { type: 'array', items: { type: 'string' } }, ai: { type: 'string', enum: ['take', 'maybe', 'skip'] } }, required: ['title', 'text'] } },
          assets: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, store: { type: 'string' }, url: { type: 'string' }, price: { type: 'string' }, licence: { type: 'string' }, picture: { type: 'string', description: 'A picture link from its page (page_pictures)' }, why: { type: 'string' } }, required: ['title', 'store', 'url'] } },
          team: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, why: { type: 'string' }, have: { type: 'boolean' }, skills: { type: 'array', items: { type: 'string' } }, tools: { type: 'array', items: { type: 'string' } } }, required: ['name', 'why'] } },
          picks: { type: 'array', items: { type: 'object', properties: { id: { type: 'string', description: 'The idea id (i1)' }, pick: { type: 'string', enum: ['take', 'maybe', 'skip'] } }, required: ['id', 'pick'] } }
        }
      },
      label: () => 'Writing the research…',
      run: async (args) => {
        const r = save(applyResearch(ensure(chatId, String(args['title'] ?? '')), args, Date.now()))
        const parts = ['why', 'ideas', 'assets', 'team', 'picks'].filter((k) => k in args)
        return { output: JSON.stringify({ saved: parts, shown: 'on the Research tab of the chat’s brainstorm; talk it through, do not repeat it' }), run: { kind: 'research', title: `Research: ${r.title}`, output: parts.map((p) => (p === 'why' ? 'why it works' : p)).join(', '), code: chatId } }
      }
    }
  ]
}
